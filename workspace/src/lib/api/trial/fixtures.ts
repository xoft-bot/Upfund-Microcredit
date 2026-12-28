// Invented records for the trial workspace. No row comes from a real person, loan or payment.
// They are made by running the trial engine's own actions on past days, so balances, schedules, ledger and audit agree by construction.
import type { Product, Setting } from "../contract";
import { addDays, dayOf, emptyState, TrialEngine } from "./engine";

export const trialPeople = [
  { id: "st-admin", name: "Miriam Atwine", email: "admin.trial@example.com", roles: ["staff", "admin"], branchId: null },
  { id: "st-manager", name: "Paul Wasswa", email: "manager.trial@example.com", roles: ["staff", "manager"], branchId: "br-kla" },
  { id: "st-officer", name: "Daniel Ochieng", email: "officer.trial@example.com", roles: ["staff", "officer"], branchId: "br-kla" },
  { id: "st-collector", name: "Brian Kizito", email: "collector.trial@example.com", roles: ["staff", "collector"], branchId: "br-kla" },
  { id: "st-accountant", name: "Peter Ssali", email: "accountant.trial@example.com", roles: ["staff", "accountant"], branchId: null },
  { id: "st-manager2", name: "Esther Nabirye", email: "manager2.trial@example.com", roles: ["staff", "manager"], branchId: "br-wak" },
  { id: "st-officer2", name: "Hope Tendo", email: "officer2.trial@example.com", roles: ["staff", "officer"], branchId: "br-wak" },
  { id: "st-collector2", name: "Joan Adong", email: "collector2.trial@example.com", roles: ["staff", "collector"], branchId: "br-wak" },
  { id: "st-pending", name: "Lydia Among", email: "new.trial@example.com", roles: [], branchId: null },
];
export const trialProducts: Product[] = [
  { id: "prod-bus", name: "Business loan", code: "BUS", monthlyRate: 10, installments: 2, cycleDays: 14, graceDays: 7, minAmount: 50000, maxAmount: 3000000, processingFee: 0, lateFee: 0, active: true, termsConfirmed: false },
  { id: "prod-per", name: "Personal loan", code: "PER", monthlyRate: 20, installments: 1, cycleDays: 14, graceDays: 7, minAmount: 50000, maxAmount: 3000000, processingFee: 0, lateFee: 0, active: true, termsConfirmed: false },
  { id: "prod-mkt", name: "Market trader loan", code: "MKT", monthlyRate: 10, installments: 4, cycleDays: 30, graceDays: 7, minAmount: 200000, maxAmount: 5000000, processingFee: 2, lateFee: 5, active: true, termsConfirmed: false },
];
const settings: Setting[] = [
  { key: "schedule_start", value: "payout", description: "Instalment dates are counted from the day the loan is paid out, not the day it was approved." },
  { key: "allocation_order", value: ["principal", "penalty", "interest"], description: "The order a payment is applied in. Principal, then penalties, then interest matches how original Upfund works today." },
  { key: "allocation_scope", value: "loan", description: "Whether that order is followed across the whole loan, or instalment by instalment starting with the oldest." },
  { key: "close_rule", value: "all_components", description: "A loan closes only once principal, interest and penalties are all paid. Original Upfund closes a loan as soon as the principal is paid." },
  { key: "allow_overpayment", value: false, description: "A payment above what is still owed is refused. When accepted, the extra is held as client credit." },
  { key: "distinct_approver", value: true, description: "The person who created an application may not approve it." },
  { key: "distinct_disburser", value: true, description: "The person who approved an application may not pay it out." },
  { key: "distinct_kyc_decider", value: true, description: "The person who sent a client's identity documents may not verify them." },
  { key: "distinct_reconciliation_decider", value: true, description: "The person who submitted a count of the day's takings may not approve it." },
  { key: "distinct_refund_decider", value: true, description: "The person who asked for a refund may not decide it." },
  { key: "assigned_only", value: true, description: "Officers and collectors may record payments only for clients assigned to them, as in original Upfund." },
  { key: "reversal_approvers", value: 1, description: "How many people it takes to reverse a payment. Two: one asks with a reason and a different person confirms." },
  { key: "writeoff_min_days_overdue", value: 90, description: "Days a loan must be overdue before an administrator may write it off, with a reason." },
  { key: "ledger_reviewed", value: false, description: "Whether an accountant has reviewed the chart of accounts and the cash-basis ledger." },
];
const names = [
  "Amina Nakimuli", "Moses Odeke", "Sarah Achan", "Joseph Mukasa", "Grace Nansamba", "David Lwanga", "Rebecca Auma", "Peter Kaggwa", "Juliet Nabukenya", "Isaac Opio", "Florence Namuddu", "Ronald Kato", "Betty Akiteng", "Samuel Byaruhanga",
  "Irene Nakazibwe", "Francis Okot", "Christine Nalubega", "Henry Tumwine", "Agnes Apio", "Robert Ssentongo", "Harriet Babirye", "Simon Emuron", "Doreen Kemigisha", "Charles Nsubuga", "Teddy Nanyonga", "Vincent Olupot", "Scovia Atuhaire", "Godfrey Kibuuka",
];
const places = { "br-kla": ["Kawempe", "Nakasero", "Wandegeya", "Kamwokya", "Owino Market", "Bwaise"], "br-wak": ["Nansana", "Kasangati", "Entebbe Road", "Gayaza"] } as const;
const trades = ["Restock retail shop", "Buy produce for resale", "Repair boda boda", "Tailoring materials", "Salon equipment", "Poultry feed", "School fees", "Mobile money float"];

/** A repeatable stream of numbers from 0 to 1, so the same day always gives the same records. */
function stream(seed: number) { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

type Habit = "good" | "late" | "part" | "stops" | "never";
/** Builds the example workspace as it would stand at `now`. `extra` adds that many further clients with one open loan each, for size checks. */
export function buildTrial(now: number, extra = 0): TrialEngine {
  let at = now;
  const live = { on: false };
  const e = new TrialEngine({ ...emptyState(), staff: trialPeople.map((p) => ({ ...p, roles: [...p.roles], active: true })), products: trialProducts.map((p) => ({ ...p })), settings: structuredClone(settings),
    branches: [{ id: "br-kla", name: "Kampala Central", code: "KLA", location: "Kampala Road", active: true }, { id: "br-wak", name: "Wakiso", code: "WAK", location: "Nansana", active: true }],
    jobs: [{ id: "late-fees", name: "Charge late fees", schedule: "Every night at 01:00", lastRunAt: null, lastResult: null }, { id: "overdue-list", name: "Update the overdue list", schedule: "Every night at 01:15", lastRunAt: null, lastResult: null }, { id: "ledger-check", name: "Check the ledger against loans", schedule: "Every night at 02:00", lastRunAt: null, lastResult: null }] },
    () => (live.on ? Date.now() : at));
  e.building = true;
  const today = dayOf(new Date(now).toISOString()), random = stream(20261227), between = (a: number, b: number) => a + Math.floor(random() * (b - a + 1));
  const as = <T>(who: string, work: () => T): T => { e.state.actorId = who; return work(); };
  let keyNo = 0; const key = () => `trial-start-${++keyNo}`;
  const events: { t: number; n: number; run: () => void }[] = [];
  const plan = (day: number, hour: number, run: () => void) => { const t = Date.parse(`${addDays(today, day)}T00:00:00Z`) + (hour - 3) * 3600_000 + events.length * 7; if (t < now) events.push({ t, n: events.length, run }); };
  const team = (branch: string) => (branch === "br-kla" ? { officer: "st-officer", manager: "st-manager", collector: "st-collector" } : { officer: "st-officer2", manager: "st-manager2", collector: "st-collector2" });

  plan(-215, 8, () => as("st-admin", () => e["post"]("opening", "Opening funding", null, null, "Opening", [["1000", 3000000, 0], ["1010", 18000000, 0], ["1020", 24000000, 0], ["3000", 0, 45000000]])));

  // Clients: branch, joining day and how far their identity check has got.
  const people = names.map((name, i) => ({ name, branch: i % 3 === 2 ? "br-wak" : "br-kla", joined: i < 22 ? -210 + i * 3 : -26 + (i - 22) * 4, id: "", kyc: i === 24 ? "pending" : i === 25 ? "submitted" : i === 26 ? "rejected" : i === 27 ? "submitted" : "verified" }));
  people.forEach((p, i) => plan(p.joined, 9, () => {
    const t = team(p.branch), area = places[p.branch as keyof typeof places];
    p.id = as(t.officer, () => e.registerClient({ displayName: p.name, externalRef: `TRL-${1001 + i}`, location: area[i % area.length] ?? "Kampala", phone: i === 9 ? "" : `0700 000 ${String(100 + i)}`, nationalId: `TRIAL-ID-${1001 + i}` }));
    const c = e.state.clients.find((x) => x.id === p.id); if (c) c.collectorId = t.collector;
    if (p.kyc !== "pending") as(t.officer, () => e.submitKyc({ clientId: p.id, documentType: i % 5 === 0 ? "Passport" : "National ID", documentRef: `TRIAL-ID-${1001 + i}`, fileName: `identity-${1001 + i}.jpg` }));
    if (i % 3 === 0) as(t.officer, () => e.addDocument({ clientId: p.id, kind: i % 2 ? "Utility bill" : "LC1 letter", number: `TRIAL-DOC-${1001 + i}`, fileName: `address-${1001 + i}.jpg`, expiresOn: null }));
    if (i % 2 === 0) as(t.officer, () => e.addGuarantor({ clientId: p.id, name: names[(i + 11) % names.length] ?? "Guarantor", relationship: i % 4 ? "Sibling" : "Business partner", phone: `0700 000 ${200 + i}` }));
    if (i % 4 === 1) as(t.officer, () => e.addCollateral({ clientId: p.id, kind: i % 8 === 1 ? "Motorcycle" : "Shop stock", description: i % 8 === 1 ? "Motorcycle, logbook held" : "Stock list signed by client", value: 900000 + i * 50000 }));
  }));
  people.forEach((p) => {
    if (p.kyc === "verified") plan(p.joined + 1, 11, () => as(team(p.branch).manager, () => { e.decideKyc({ clientId: p.id, approve: true, note: "" }); const doc = e.state.documents.find((d) => d.clientId === p.id && !d.identity); if (doc) e.reviewDocument({ id: doc.id, approve: true, note: "" }); const g = e.state.guarantors.find((x) => x.clientId === p.id); if (g) e.setGuarantor({ id: g.id, action: "confirm" }); }));
    if (p.kyc === "rejected") plan(p.joined + 1, 11, () => as(team(p.branch).manager, () => e.decideKyc({ clientId: p.id, approve: false, note: "Photo is not readable. Take it again." })));
  });

  // Loans: who, product, amount, payout day and how they repay.
  const loans: [number, string, number, number, Habit][] = [
    [0, "prod-bus", 1000000, -168, "good"], [1, "prod-per", 400000, -160, "late"], [3, "prod-mkt", 1600000, -155, "good"], [2, "prod-bus", 800000, -150, "good"], [4, "prod-per", 300000, -190, "stops"], [5, "prod-bus", 1200000, -140, "late"],
    [6, "prod-mkt", 2000000, -118, "good"], [7, "prod-bus", 600000, -112, "good"], [8, "prod-per", 500000, -104, "good"], [10, "prod-mkt", 1200000, -96, "part"], [9, "prod-bus", 900000, -92, "stops"], [11, "prod-per", 250000, -84, "good"],
    [0, "prod-bus", 1500000, -78, "good"], [12, "prod-mkt", 2400000, -70, "good"], [13, "prod-bus", 700000, -66, "late"], [14, "prod-per", 350000, -58, "good"], [15, "prod-bus", 1100000, -52, "good"], [3, "prod-per", 450000, -45, "good"],
    [16, "prod-bus", 950000, -40, "part"], [17, "prod-mkt", 3000000, -36, "good"], [7, "prod-bus", 750000, -33, "good"], [18, "prod-bus", 1300000, -26, "good"], [19, "prod-per", 550000, -23, "never"], [1, "prod-bus", 650000, -17, "good"],
    [20, "prod-bus", 850000, -13, "good"], [21, "prod-per", 300000, -11, "good"], [2, "prod-mkt", 1800000, -9, "good"], [5, "prod-per", 400000, -7, "good"], [11, "prod-bus", 1000000, -5, "good"], [8, "prod-bus", 1250000, -3, "good"], [15, "prod-per", 500000, -2, "good"],
  ];
  const lend = (who: number, product: string, amount: number, day: number, upTo: "draft" | "submitted" | "risk" | "review" | "approved" | "paid", onPaid?: (loanId: string) => void) => {
    const p = people[who]; if (!p) return;
    const t = team(p.branch); let id = "";
    plan(day - 4, 10, () => { id = as(t.officer, () => e.createApplication({ clientId: p.id, productId: product, requestedAmount: amount, purpose: trades[(who + amount / 50000) % trades.length] ?? "Working capital" })); });
    if (upTo === "draft") return;
    plan(day - 4, 12, () => as(t.officer, () => e.moveApplication({ id, from: "draft", to: "submitted" })));
    if (upTo === "submitted") return;
    plan(day - 3, 10, () => as(t.officer, () => e.saveRisk({ applicationId: id, monthlyIncome: Math.round(amount * (1.1 + random())), monthlyExpenses: Math.round(amount * 0.4), otherDebt: 0, score: between(3, 5), note: "Visited the business and checked the sales book." })));
    if (upTo === "risk") return;
    plan(day - 2, 11, () => as(t.manager, () => e.moveApplication({ id, from: "submitted", to: "under_review" })));
    if (upTo === "review") return;
    plan(day - 1, 14, () => as(t.manager, () => e.moveApplication({ id, from: "under_review", to: "approved", reason: "Good repayment ability" })));
    if (upTo === "approved") return;
    plan(day, 10, () => { const loan = as("st-accountant", () => e.payOut({ applicationId: id, method: "mobile_money", reference: `TRIAL-MM-${1000 + events.length % 9000}-${who}`, requestKey: key() })); onPaid?.(loan); });
  };
  loans.forEach(([who, product, amount, day, habit], n) => {
    let loanId = ""; const p = people[who], terms = trialProducts.find((x) => x.id === product); if (!p || !terms) return;
    lend(who, product, amount, day, "paid", (id) => { loanId = id; });
    const pay = (when: number, share: (scheduled: number, paid: number, owed: number) => number, seq: number) => plan(when, 11 + (n % 5), () => {
      const l = e.state.loans.find((x) => x.id === loanId); if (!l || l.status !== "active") return;
      const list = e.state.instalments.filter((i) => i.loanId === loanId), owed = l.owed.principal + l.owed.interest + l.owed.penalty;
      const scheduled = list.filter((i) => i.seq <= seq).reduce((s, i) => s + i.due.principal + i.due.interest, 0), paid = l.principal + l.interest - (l.owed.principal + l.owed.interest);
      const value = Math.min(owed, Math.round(share(scheduled, paid, owed)));
      if (value > 0) as(team(p.branch).collector, () => e.recordPayment({ loanId, amount: value, method: (n + seq) % 3 === 0 ? "cash" : "mobile_money", requestKey: key() }));
    });
    for (let seq = 1; seq <= terms.installments; seq += 1) {
      const due = day + seq * terms.cycleDays, last = seq === terms.installments;
      if (habit === "good") pay(due - between(0, 2), (s, paid, owed) => (last ? owed : s - paid), seq);
      if (habit === "late") pay(due + between(4, 12), (s, paid, owed) => (last ? owed : s - paid), seq);
      if (habit === "part") { pay(due + between(0, 5), (s, paid) => (s - paid) * 0.5, seq); }
      if (habit === "stops" && seq === 1) pay(due + 3, (s) => s * 0.3, seq);
    }
  });
  // Work in progress today.
  lend(23, "prod-bus", 900000, 3, "draft"); lend(4, "prod-per", 200000, 2, "draft"); lend(25, "prod-bus", 1400000, 2, "submitted"); lend(13, "prod-bus", 800000, 2, "submitted"); lend(22, "prod-mkt", 2600000, 2, "risk");
  lend(12, "prod-per", 450000, 1, "review"); lend(21, "prod-bus", 1000000, 1, "review"); lend(14, "prod-bus", 1150000, 0, "approved"); lend(6, "prod-per", 600000, 0, "approved");
  plan(-30, 10, () => { const p = people[9]; if (!p) return; const id = as("st-officer", () => e.createApplication({ clientId: p.id, productId: "prod-bus", requestedAmount: 2000000, purpose: "Second shop" })); as("st-officer", () => e.moveApplication({ id, from: "draft", to: "submitted" })); as("st-manager", () => e.moveApplication({ id, from: "submitted", to: "declined", reason: "Current loan is overdue" })); });

  // Counting the takings each evening; the last days are still to be counted, and one count has a difference.
  const count = (day: number, off: number, decide: boolean) => plan(day, 18, () => {
    for (const branch of ["br-kla", "br-wak"]) for (const method of ["cash", "mobile_money"] as const) {
      const t = team(branch), date = addDays(today, day), expected = as(t.collector, () => e.payments()).filter((p) => p.status === "posted" && !p.reconciliationId && p.method === method && dayOf(p.recordedAt) === date).reduce((s, p) => s + p.amount, 0);
      if (!expected) continue;
      const id = as(t.collector, () => e.submitReconciliation({ date, method, counted: expected + off, note: off ? "Short by one note, rechecking the bag" : "", requestKey: key() }));
      if (decide) as("st-accountant", () => e.decideReconciliation({ id, approve: true, note: off ? "Accepted" : "" }));
    }
  });
  const extraPay = (day: number, who: number, amount: number, method: "cash" | "mobile_money") => plan(day, 12, () => { const l = e.state.loans.find((x) => x.status === "active" && x.clientId === people[who]?.id); if (l) as(team(people[who]?.branch ?? "br-kla").collector, () => e.recordPayment({ loanId: l.id, amount, method, requestKey: key() })); });
  extraPay(-3, 18, 120000, "cash"); extraPay(-3, 16, 90000, "cash"); extraPay(-2, 19, 75000, "cash"); extraPay(-1, 10, 110000, "mobile_money"); extraPay(-1, 1, 60000, "cash");
  for (let d = -200; d <= -4; d += 1) count(d, 0, true);
  count(-3, -5000, false);
  for (let d = -196; d <= -4; d += 14) plan(d, 16, () => as("st-accountant", () => { const cash = e.bank().accounts.find((a) => a.code === "1000")?.ledger ?? 0, spare = Math.floor((cash - 2000000) / 100000) * 100000; if (spare > 0) e.recordTransfer({ from: "1000", to: "1020", amount: spare, reference: `TRIAL-DEP-${200 + d}`, requestKey: key() }); }));

  // A wrong amount corrected, client credit with a refund waiting, a write-off and part of it recovered.
  plan(-20, 15, () => { const p = e.state.payments.filter((x) => x.status === "posted" && !x.reconciliationId).at(-1), l = e.state.loans.find((x) => x.status === "active" && x.owed.principal > 300000); if (!l) return; void p; const c = e.state.clients.find((x) => x.id === l.clientId); const r = as(team(c?.branchId ?? "br-kla").collector, () => e.recordPayment({ loanId: l.id, amount: 150000, method: "cash", requestKey: key() })); as("st-accountant", () => e.reversePayment({ paymentId: r.paymentId, reason: "Entered on the wrong loan", requestKey: key() })); });
  plan(-66, 13, () => as("st-admin", () => { const l = e.state.loans.find((x) => x.status === "active" && x.clientId === people[4]?.id); if (l) e.writeOff({ loanId: l.id, reason: "Client moved away and could not be traced", requestKey: key() }); }));
  plan(-18, 13, () => as("st-collector", () => { const w = e.state.writeOffs[0]; if (w) e.recordRecovery({ loanId: w.loanId, amount: 60000, method: "mobile_money", requestKey: key() }); }));
  plan(-6, 9, () => { const rule = e.state.settings.find((s) => s.key === "allow_overpayment"), l = e.state.loans.filter((x) => x.status === "active" && x.productId === "prod-bus" && x.clientId === people[18]?.id)[0]; if (!rule || !l) return; rule.value = true; const owed = l.owed.principal + l.owed.interest; as("st-accountant", () => e.recordPayment({ loanId: l.id, amount: owed + 45000, method: "mobile_money", requestKey: key() })); rule.value = false; as("st-officer", () => { const c = e.state.clients.find((x) => x.id === l.clientId); if (c?.branchId === "br-kla") e.requestRefund({ loanId: l.id, amount: 25000, reason: "Client paid twice by mistake", requestKey: key() }); }); });
  plan(-8, 9, () => as("st-collector", () => { const due = e.calendar().filter((i) => i.state === "overdue").slice(0, 3).map((i) => e.state.loans.find((l) => l.id === i.loanId)?.clientId).filter((x): x is string => !!x); if (due.length) e.sendMessage({ clientIds: [...new Set(due)], channel: "sms", body: "Hello {name}, {amount} was due on {date}. Please visit the branch or pay by mobile money. Upfund", requestKey: key() }); }));
  for (const j of ["late-fees", "overdue-list", "ledger-check"]) plan(-1, 1, () => as("st-accountant", () => e.runJob(j)));

  for (const ev of events.sort((a, b) => a.t - b.t || a.n - b.n)) { at = ev.t; ev.run(); }

  // Statement lines: older movements already matched, the last days waiting, plus charges nobody has recorded.
  at = now; e.state.actorId = "st-accountant";
  let line = 0;
  for (const entry of e.state.entries) {
    if (entry.kind === "opening") continue;
    const day = dayOf(entry.at), recent = day > addDays(today, -12);
    for (const l of entry.lines) {
      if (l.account !== "1010" && l.account !== "1020") continue;
      if (day > addDays(today, -2)) continue;
      line += 1;
      e.state.bankLines.push({ id: `bank-${String(line).padStart(4, "0")}`, account: l.account, date: day, text: `${l.debit ? "Received" : "Sent"} · ${entry.sourceRef ?? entry.ref}`, amount: l.debit - l.credit, status: recent ? "unmatched" : "matched", entryRef: recent ? null : entry.ref, note: null });
    }
  }
  e.state.bankLines.push({ id: "bank-charge-1", account: "1020", date: addDays(today, -7), text: "Monthly account charge", amount: -15000, status: "unmatched", entryRef: null, note: null }, { id: "bank-charge-2", account: "1010", date: addDays(today, -5), text: "Sender not identified", amount: 80000, status: "unmatched", entryRef: null, note: null });

  for (let i = 0; i < extra; i += 1) {
    at = now - (20 + (i % 60)) * 86400_000 / 4;
    const t = team("br-kla"), id = as(t.officer, () => e.registerClient({ displayName: `Sample Client ${i + 1}`, externalRef: `BULK-${i + 1}`, location: "Kawempe", phone: `0701 ${String(100 + (i % 900))} ${String(100 + (Math.floor(i / 900) * 7) % 900)}`, nationalId: "" }));
    const c = e.state.clients.find((x) => x.id === id); if (c) { c.kycStatus = "verified"; c.collectorId = t.collector; }
    const app = as(t.officer, () => { const a = e.createApplication({ clientId: id, productId: "prod-bus", requestedAmount: 500000 }); e.moveApplication({ id: a, from: "draft", to: "submitted" }); e.saveRisk({ applicationId: a, monthlyIncome: 900000, monthlyExpenses: 300000, otherDebt: 0, score: 4, note: "Sample check" }); return a; });
    as(t.manager, () => { e.moveApplication({ id: app, from: "submitted", to: "under_review" }); e.moveApplication({ id: app, from: "under_review", to: "approved" }); });
    const loan = as("st-accountant", () => e.payOut({ applicationId: app, method: "mobile_money", reference: "TRIAL-BULK", requestKey: key() }));
    as(t.collector, () => { e.recordPayment({ loanId: loan, amount: 100000, method: "cash", requestKey: key() }); e.recordPayment({ loanId: loan, amount: 50000, method: "mobile_money", requestKey: key() }); });
  }
  for (let i = 0; i < extra / 2; i += 1) e.state.staff.push({ id: `st-bulk-${i + 1}`, name: `Sample Staff ${i + 1}`, email: `staff${i + 1}@example.com`, roles: ["staff", i % 3 ? "collector" : "officer"], branchId: i % 2 ? "br-wak" : "br-kla", active: true });
  for (const n of e.state.notes) if (dayOf(n.at) < addDays(today, -6)) n.readBy = trialPeople.map((p) => p.id);
  e.state.keys = {}; e.state.actorId = "st-admin"; e.state.branchScope = null;
  e.building = false; live.on = true;
  return e;
}
