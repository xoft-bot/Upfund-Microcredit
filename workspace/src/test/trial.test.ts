import { beforeEach, describe, expect, it } from "vitest";
import { ApiError, toApiError, type ApiErrorCode } from "@/lib/api/contract";
import { trialAllowedOn } from "@/lib/api/mode";
import { createTrial, type Trial } from "@/lib/api/trial/adapter";
import { allocate, buildQuote } from "@/lib/api/trial/engine";
import { buildTrial, trialProducts } from "@/lib/api/trial/fixtures";
import { parseStatement } from "@/components/workspace/finance";
import { csvText } from "@/components/workspace/ui";

// The trial adapter's rules, through the same contract the screens use. No network, no database.
const now = Date.now();
const key = () => crypto.randomUUID();
let t: Trial;
const as = (id: string) => t.actAs(id);
async function refused(work: Promise<unknown>, code: ApiErrorCode) {
  const error = await work.then(() => null, (e: unknown) => toApiError(e));
  expect(error, `expected ${code}`).toBeInstanceOf(ApiError);
  expect(error?.code).toBe(code);
}
const openLoan = async (least = 100000) => { const l = (await t.api.loans()).find((x) => x.status === "active" && x.branchName === "Kampala Central" && x.totalOutstanding > least); if (!l) throw new Error("no open loan"); return l; };
beforeEach(() => { t = createTrial(buildTrial(now), { delay: 0 }); });

describe("money actions happen once", () => {
  it("a payment sent twice with one key is posted once, even at the same moment", async () => {
    as("st-collector"); const l = await openLoan(), before = (await t.api.payments()).length, requestKey = key();
    const input = { loanId: l.id, amount: 25000, method: "cash" as const, requestKey };
    const [a, b] = await Promise.all([t.api.recordPayment(input), t.api.recordPayment(input)]);
    expect(a).toEqual(b);
    expect((await t.api.payments()).length).toBe(before + 1);
    expect((await t.api.loans()).find((x) => x.id === l.id)?.totalOutstanding).toBe(l.totalOutstanding - 25000);
  });
  it("the same key for a different payment is refused", async () => {
    as("st-collector"); const l = await openLoan(), requestKey = key();
    await t.api.recordPayment({ loanId: l.id, amount: 25000, method: "cash", requestKey });
    await refused(t.api.recordPayment({ loanId: l.id, amount: 30000, method: "cash", requestKey }), "IDEMPOTENCY_CONFLICT");
  });
  it("a payment whose reply was lost can be repeated safely", async () => {
    as("st-collector"); const l = await openLoan(), before = (await t.api.payments()).length, input = { loanId: l.id, amount: 25000, method: "cash" as const, requestKey: key() };
    t.set({ next: "lost-reply" });
    await refused(t.api.recordPayment(input), "TIMEOUT");
    await t.api.recordPayment(input);
    expect((await t.api.payments()).length).toBe(before + 1);
  });
  it("a payout is made once, and a second payout of the same application is refused", async () => {
    as("st-accountant"); const a = (await t.api.applications()).find((x) => x.status === "approved")!; const before = (await t.api.loans()).length, input = { applicationId: a.id, method: "cash" as const, reference: "TEST-1", requestKey: key() };
    expect(await t.api.payOut(input)).toBe(await t.api.payOut(input));
    expect((await t.api.loans()).length).toBe(before + 1);
    await refused(t.api.payOut({ ...input, requestKey: key() }), "ALREADY_DISBURSED");
  });
  it("a simulated double tap reports that it was carried out once", async () => {
    as("st-collector"); const l = await openLoan(), before = (await t.api.payments()).length;
    t.set({ next: "duplicate" });
    await t.api.recordPayment({ loanId: l.id, amount: 25000, method: "cash", requestKey: key() });
    expect((await t.api.payments()).length).toBe(before + 1);
    expect(t.controls().note).toContain("carried out once");
  });
});

describe("conflicts and failures", () => {
  it("a stage move from an old screen is refused", async () => {
    as("st-manager"); const a = (await t.api.applications()).find((x) => x.status === "under_review")!;
    await t.api.moveApplication({ id: a.id, from: "under_review", to: "declined", reason: "Too much debt" });
    await refused(t.api.moveApplication({ id: a.id, from: "under_review", to: "approved" }), "STALE_STATE");
  });
  it("a colleague's change wins and the later one is refused", async () => {
    as("st-manager"); const a = (await t.api.applications()).find((x) => x.status === "under_review")!;
    t.set({ next: "conflict" });
    await refused(t.api.moveApplication({ id: a.id, from: "under_review", to: "approved" }), "STALE_STATE");
    expect((await t.api.applications()).find((x) => x.id === a.id)?.status).toBe("declined");
  });
  it("a colleague's payment is kept and mine is refused until I see the new balance", async () => {
    as("st-collector"); const l = await openLoan(), input = { loanId: l.id, amount: 25000, method: "cash" as const, requestKey: key() };
    t.set({ next: "conflict" });
    await refused(t.api.recordPayment(input), "STALE_STATE");
    expect((await t.api.loans()).find((x) => x.id === l.id)?.totalOutstanding).toBe(l.totalOutstanding - 1000);
    await t.api.recordPayment(input);
    expect((await t.api.loans()).find((x) => x.id === l.id)?.totalOutstanding).toBe(l.totalOutstanding - 26000);
  });
  it("a request lost on the way changes nothing", async () => {
    as("st-collector"); const l = await openLoan(), before = JSON.stringify(t.engine.state);
    t.set({ next: "fail" });
    await refused(t.api.recordPayment({ loanId: l.id, amount: 25000, method: "cash", requestKey: key() }), "NETWORK");
    expect(JSON.stringify(t.engine.state)).toBe(before);
  });
  it("an ended session refuses everything until the person signs in again", async () => {
    as("st-admin"); t.set({ next: "session" });
    await refused(t.api.applyLateFees(), "UNAUTHENTICATED"); await refused(t.api.loans(), "UNAUTHENTICATED");
    t.resume(); expect((await t.api.loans()).length).toBeGreaterThan(0);
  });
  it("offline and failed loading are network errors", async () => {
    t.set({ offline: true }); await refused(t.api.loans(), "NETWORK");
    t.set({ offline: false, reads: "fail" }); await refused(t.api.loans(), "NETWORK");
  });
  it("counts requests against original Upfund's 60 a minute", async () => {
    const before = t.callsLastMinute(); await t.api.loans(); await t.api.summary(); expect(t.callsLastMinute()).toBe(before + 2);
  });
});

describe("who may do what", () => {
  it("each role is refused what it may not do", async () => {
    const l = await openLoan(), app = (await t.api.applications()).find((x) => x.status === "approved")!;
    as("st-collector"); await refused(t.api.createApplication({ clientId: l.clientId, productId: "prod-bus", requestedAmount: 100000 }), "FORBIDDEN"); await refused(t.api.finance(), "FORBIDDEN"); await refused(t.api.audit(), "FORBIDDEN");
    as("st-officer"); await refused(t.api.payOut({ applicationId: app.id, method: "cash", reference: "TEST", requestKey: key() }), "FORBIDDEN"); await refused(t.api.bank(), "FORBIDDEN");
    as("st-manager"); await refused(t.api.writeOff({ loanId: l.id, reason: "Test reason", requestKey: key() }), "FORBIDDEN"); await refused(t.api.saveSetting({ key: "close_rule", value: "principal_only" }), "FORBIDDEN");
    as("st-accountant"); await refused(t.api.registerClient({ displayName: "New Person", externalRef: "X-1", location: "Kawempe", phone: "", nationalId: "" }), "FORBIDDEN");
    as("st-pending"); await refused(t.api.loans(), "FORBIDDEN");
  });
  it("the maker cannot also be the checker", async () => {
    as("st-admin"); const c = (await t.api.clients()).find((x) => x.kycStatus === "verified")!;
    const id = (await t.api.createApplication({ clientId: c.id, productId: "prod-bus", requestedAmount: 100000 })) as string;
    await t.api.moveApplication({ id, from: "draft", to: "submitted" }); await t.api.moveApplication({ id, from: "submitted", to: "under_review" });
    await refused(t.api.moveApplication({ id, from: "under_review", to: "approved" }), "RISK_REQUIRED");
    await t.api.saveRisk({ applicationId: id, monthlyIncome: 500000, monthlyExpenses: 200000, otherDebt: 0, score: 4, note: "Checked" });
    await refused(t.api.moveApplication({ id, from: "under_review", to: "approved" }), "SEPARATION_OF_DUTIES");
  });
  it("branch staff see and touch only their own branch", async () => {
    as("st-manager2"); expect(new Set((await t.api.clients()).map((c) => c.branchName))).toEqual(new Set(["Wakiso"]));
    as("st-admin"); const other = (await t.api.loans()).find((l) => l.branchName === "Kampala Central")!;
    as("st-manager2"); await refused(t.api.statement(other.id), "NOT_FOUND"); await refused(t.api.setBranch(null), "FORBIDDEN");
  });
  it("a collector records payments only for assigned clients", async () => {
    as("st-collector"); const l = await openLoan();
    as("st-manager"); await t.api.assignClients({ clientIds: [l.clientId], officerId: null, collectorId: null });
    as("st-collector"); await refused(t.api.recordPayment({ loanId: l.id, amount: 1000, method: "cash", requestKey: key() }), "NOT_ASSIGNED");
  });
  it("nobody changes their own access", async () => { as("st-admin"); await refused(t.api.setStaffRoles({ userId: "st-admin", roles: ["collector"] }), "FORBIDDEN"); });
});

describe("totals agree on every screen", () => {
  async function agree() {
    as("st-admin");
    const s = await t.api.summary(), loans = await t.api.loans(), f = await t.api.finance(), branches = await t.api.branches(), fin = await t.api.financials({ from: "2020-01-01", to: "2099-12-31" }), trend = await t.api.parTrend("weeks"), c = await t.api.corrections();
    const open = loans.filter((l) => l.status === "active" || l.status === "overdue"), sum = (n: number[]) => n.reduce((a, b) => a + b, 0);
    expect(sum(open.map((l) => l.outstandingPrincipal))).toBe(s.balance); expect(open.length).toBe(s.open_loans);
    expect(f.portfolio_ledger).toBe(s.balance); expect(sum(branches.map((b) => b.balance))).toBe(s.balance); expect(sum(s.product_mix.map((p) => p.outstanding))).toBe(s.balance); expect(trend.at(-1)?.balance).toBe(s.balance); expect(trend.at(-1)?.par30).toBe(s.par["30"]);
    expect(sum(Object.values(s.ageing))).toBe(s.overdue_amount);
    expect([f.portfolio_difference, f.trial_balance_difference, f.unbalanced_entries, f.interest_difference, fin.difference]).toEqual([0, 0, 0, 0, 0]);
    expect(-(f.accounts.find((a) => a.code === "2000")?.balance ?? 0)).toBe(sum(c.credits.map((x) => x.amount))); expect(sum(c.writeOffs.map((w) => w.principal))).toBe(s.written_off_total);
    for (const l of loans) { const st = await t.api.statement(l.id), r = await t.api.loanRecord(l.id); if (l.status !== "written_off") expect(sum(st.schedule.map((i) => i.amount_due - i.amount_paid))).toBe(l.totalOutstanding); expect(r.rows.at(-1)?.balance).toBe(l.totalOutstanding); }
  }
  it("in the starting records", agree);
  it("after payments, a reversal, a payout, a write-off, a recovery, a refund and late fees", async () => {
    as("st-collector"); const l = await openLoan();
    const p = (await t.api.recordPayment({ loanId: l.id, amount: 40000, method: "cash", requestKey: key() })) as { paymentId: string }; await t.api.recordPayment({ loanId: l.id, amount: 15000, method: "mobile_money", requestKey: key() });
    as("st-accountant"); expect(await t.api.reversePayment({ paymentId: p.paymentId, reason: "Wrong loan", requestKey: key() })).toEqual({ status: "reversed" });
    await t.api.payOut({ applicationId: (await t.api.applications()).find((x) => x.status === "approved")!.id, method: "mobile_money", reference: "TEST-2", requestKey: key() });
    const r = (await t.api.corrections()).refunds.find((x) => x.status === "requested")!; await t.api.decideRefund({ id: r.id, approve: true, method: "cash", reference: "RF-1", note: "", requestKey: key() });
    await t.api.applyLateFees();
    as("st-admin"); await t.api.saveSetting({ key: "writeoff_min_days_overdue", value: 30 });
    const late = (await t.api.loans()).filter((x) => x.status === "overdue" && x.outstandingPrincipal > 0).sort((a, b) => b.daysOverdue - a.daysOverdue)[0]!;
    await t.api.writeOff({ loanId: late.id, reason: "Cannot be traced", requestKey: key() }); await t.api.recordRecovery({ loanId: late.id, amount: 10000, method: "cash", requestKey: key() });
    await agree();
  });
});

describe("lending rules", () => {
  it("works out flat interest and gives the last instalment the remainder", () => {
    const q = buildQuote(trialProducts[0]!, 1000000, "2026-01-01");
    expect(q.interest).toBe(93333); expect(q.schedule.map((s) => [s.dueOn, s.principal, s.interest])).toEqual([["2026-01-15", 500000, 46666], ["2026-01-29", 500000, 46667]]);
  });
  it("takes the processing fee from the money paid out", () => { const q = buildQuote({ monthlyRate: 20, installments: 1, cycleDays: 14, processingFee: 2 }, 500000, "2026-01-01"); expect([q.interest, q.fee, q.paidOut]).toEqual([46667, 10000, 490000]); });
  it("splits UGX 600,000 as the existing backend does under each order", () => {
    const due = [46666, 46667].map((interest, i) => ({ id: String(i), due: { principal: 500000, interest, penalty: 0 }, paid: { principal: 0, interest: 0, penalty: 0 } })), got = (part: "principal" | "interest", a: Record<string, Record<string, number>>) => Object.values(a).reduce((s, x) => s + (x[part] ?? 0), 0);
    const first = allocate(due, 600000, ["principal", "penalty", "interest"], "loan"); expect([got("principal", first.alloc), got("interest", first.alloc), first.left]).toEqual([600000, 0, 0]);
    const other = allocate(due, 600000, ["interest", "penalty", "principal"], "loan"); expect([got("principal", other.alloc), got("interest", other.alloc)]).toEqual([506667, 93333]);
  });
  it("refuses a payment above what is owed unless the rule allows it, then holds the extra as credit", async () => {
    as("st-accountant"); const l = await openLoan(), input = { loanId: l.id, amount: l.totalOutstanding + 5000, method: "cash" as const, requestKey: key() };
    await refused(t.api.recordPayment(input), "OVERPAYMENT");
    as("st-admin"); await t.api.saveSetting({ key: "allow_overpayment", value: true }); await t.api.recordPayment(input);
    const after = (await t.api.loans()).find((x) => x.id === l.id); expect([after?.status, after?.credit]).toEqual(["completed", 5000]);
  });
  it("needs a second person to reverse when the rule says two", async () => {
    as("st-admin"); await t.api.saveSetting({ key: "reversal_approvers", value: 2 }); const p = (await t.api.payments()).find((x) => x.status === "posted" && !x.reconciliationId)!;
    as("st-accountant"); expect(await t.api.reversePayment({ paymentId: p.id, reason: "Wrong loan", requestKey: key() })).toEqual({ status: "pending" }); expect(await t.api.reversePayment({ paymentId: p.id, reason: "Wrong loan", requestKey: key() })).toEqual({ status: "pending" });
    as("st-admin"); expect(await t.api.reversePayment({ paymentId: p.id, reason: "Wrong loan", requestKey: key() })).toEqual({ status: "reversed" });
  });
  it("keeps counted payments from being reversed and frees them when the count is rejected", async () => {
    as("st-admin"); const p = (await t.api.payments()).find((x) => x.status === "posted" && !x.reconciliationId && x.method === "cash")!, date = new Date(Date.parse(p.recordedAt) + 3 * 3600_000).toISOString().slice(0, 10);
    as("st-collector"); const total = (await t.api.payments()).filter((x) => x.status === "posted" && !x.reconciliationId && x.method === "cash" && new Date(Date.parse(x.recordedAt) + 3 * 3600_000).toISOString().slice(0, 10) === date).reduce((s, x) => s + x.amount, 0);
    if (total === 0) as("st-collector2");
    await refused(t.api.submitReconciliation({ date, method: "cash", counted: 1, note: "", requestKey: key() }), "VALIDATION");
    const id = (await t.api.submitReconciliation({ date, method: "cash", counted: 1, note: "Bag was short", requestKey: key() })) as string;
    as("st-accountant"); await refused(t.api.reversePayment({ paymentId: p.id, reason: "Wrong loan", requestKey: key() }), "RECONCILED");
    await t.api.decideReconciliation({ id, approve: false, note: "Count it again" }); expect((await t.api.payments()).find((x) => x.id === p.id)?.reconciliationId).toBeNull();
  });
  it("writes off only loans past the limit, and caps what can be recovered", async () => {
    as("st-admin"); const l = (await t.api.loans()).find((x) => x.status === "overdue" && x.daysOverdue < 90)!; await refused(t.api.writeOff({ loanId: l.id, reason: "Too soon", requestKey: key() }), "NOT_ELIGIBLE");
    const w = (await t.api.corrections()).writeOffs[0]!; await refused(t.api.recordRecovery({ loanId: w.loanId, amount: 99999999, method: "cash", requestKey: key() }), "OVERPAYMENT");
  });
  it("matches a statement line only to an entry of the same amount, once", async () => {
    as("st-accountant"); const b = await t.api.bank(), l = b.lines.find((x) => x.suggestion)!, wrong = b.entries.find((e) => e.account === l.account && e.amount !== l.amount)!;
    await refused(t.api.matchBankLine({ id: l.id, entryRef: wrong.ref }), "VALIDATION"); await t.api.matchBankLine({ id: l.id, entryRef: l.suggestion! }); await refused(t.api.matchBankLine({ id: l.id, entryRef: l.suggestion! }), "STALE_STATE");
  });
  it("adds a statement twice without doubling its lines", async () => {
    as("st-accountant"); const lines = [{ date: "2026-12-01", text: "Deposit", amount: 5000 }, { date: "2026-12-01", text: "Deposit", amount: 5000 }]; expect(await t.api.importBankLines({ account: "1020", lines })).toEqual({ added: 2, skipped: 0 }); expect(await t.api.importBankLines({ account: "1020", lines })).toEqual({ added: 0, skipped: 2 });
  });
});

describe("trial data stays apart from real records", () => {
  it("can never be switched on at a published address", () => {
    for (const host of ["upfund-credit-compass.lovable.app", "upfund.co.ug", "project--0356e4a3-aa73-4884-a181-0853fa13171e.lovable.app", "id-preview--x.evil.com"]) expect(trialAllowedOn(host, false, undefined)).toBe(false);
  });
  it("is available on unpublished previews", () => { for (const host of ["id-preview-3--0356e4a3-aa73-4884-a181-0853fa13171e.lovable.app", "id-preview--0356e4a3-aa73-4884-a181-0853fa13171e.lovable.app", "localhost"]) expect(trialAllowedOn(host, false, undefined)).toBe(true); });
});

describe("files in and out", () => {
  it("reads statement lines and counts the ones it cannot read", () => { expect(parseStatement('date,description,amount\n2026-12-20,"Paid, by client",150000\n2026-12-21,Charge,-15000\n2026-12-22,No amount,')).toEqual({ lines: [{ date: "2026-12-20", text: "Paid, by client", amount: 150000 }, { date: "2026-12-21", text: "Charge", amount: -15000 }], bad: 1 }); });
  it("defuses spreadsheet formulas in exports but keeps negative numbers", () => { expect(csvText(["Name", "Amount"], [["=HYPERLINK(1)", -500], ['A, "B"', 1]])).toBe('Name,Amount\r\n\'=HYPERLINK(1),-500\r\n"A, ""B""",1'); });
});

describe("size", () => {
  it("holds 2,000 further clients and 4,000 payments and still agrees", async () => {
    const big = createTrial(buildTrial(now, 2000), { delay: 0 }), times: Record<string, number> = {};
    big.actAs("st-admin");
    for (const name of ["loans", "summary", "calendar", "scorecard", "finance"] as const) { const start = performance.now(); await big.api[name](); times[name] = Math.round(performance.now() - start); }
    const start = performance.now(); await big.api.parTrend("weeks"); times["parTrend"] = Math.round(performance.now() - start);
    console.log("SIZE", JSON.stringify(times));
    expect((await big.api.finance()).portfolio_difference).toBe(0); expect((await big.api.summary()).open_loans).toBeGreaterThan(2000);
  }, 60000);
});
