// The trial workspace: one consistent set of invented records and the rules that change them.
// Everything here is illustrative. Original Upfund's backend stays the authority for calculation and posting.
// The rules mirror the checked database actions of the existing backend, so the screens behave the same against either.
import { allowed, type Permission } from "@/lib/permissions";
import {
  allocationOrders, ApiError, exampleLoan, type ActivityItem, type AllocationResult, type Application, type ApplicationRecord, type ApplicationStatus, type AuditEntry,
  type BankView, type Branch, type Client, type ClientDocument, type ClientRecord, type Collateral, type Corrections, type FinanceCheck, type Financials, type Guarantor,
  type Instalment, type Job, type JournalLine, type Loan, type LoanRecord, type Me, type Message, type Method, type MoneyAccount, type NotificationItem, type ParPoint,
  type ParRange, type Payment, type PaymentMethod, type Product, type Quote, type Receipt, type Reconciliation, type Recovery, type Refund, type ReversalRequest, type RiskCheck,
  type ListName, type ListQuery, type ListRows, type Page, type ScoreRow, type Setting, type Statement, type Summary, type TeamMember, type WorkspaceApi, type WriteOff,
} from "../contract";
import { exampleSummary, type OverdueFigures } from "@/lib/overdue-summary";
import { pageOf, sourcesFor, type ListSource } from "../list";

type Part = "principal" | "interest" | "penalty";
type Split = Record<Part, number>;
interface SStaff { id: string; name: string; email: string; roles: string[]; branchId: string | null; active: boolean }
interface SBranch { id: string; name: string; code: string; location: string; active: boolean }
type SClient = Omit<Client, "branchName" | "branchId"> & { branchId: string; createdBy: string | null };
interface SApplication {
  id: string; ref: string; clientId: string; productId: string; amount: number; purpose: string | null; status: ApplicationStatus; createdAt: string; createdBy: string;
  decidedBy: string | null; decidedAt: string | null; reason: string | null; risk: Omit<RiskCheck, "instalmentShare"> | null;
}
interface SLoan {
  id: string; ref: string; applicationId: string; clientId: string; productId: string; principal: number; interest: number; fee: number; owed: Split; credit: number;
  status: "active" | "completed" | "written_off"; at: string; by: string; approvedBy: string | null; method: Method; reference: string; grace: number; lateFee: number; closedAt: string | null;
}
interface SInst { id: string; loanId: string; seq: number; dueOn: string; due: Split; paid: Split; feeApplied: boolean }
interface SPayment {
  id: string; ref: string; loanId: string; amount: number; method: PaymentMethod; status: "posted" | "reversed"; split: Split; over: number; at: string; by: string;
  reconciliationId: string | null; alloc: Record<string, Split>; reversedAt: string | null; balanceAfter: number;
}
interface SEntry { id: string; ref: string; kind: string; memo: string; at: string; by: string; loanId: string | null; branchId: string | null; sourceRef: string | null; lines: { account: string; debit: number; credit: number }[] }
interface SWriteOff { id: string; loanId: string; principal: number; interest: number; penalty: number; days: number; reason: string; at: string; by: string }
interface SBankLine { id: string; account: "1010" | "1020"; date: string; text: string; amount: number; status: "unmatched" | "matched" | "explained"; entryRef: string | null; note: string | null }
interface SNote { id: string; role: string; title: string; body: string; link: string; at: string; branchId: string | null; readBy: string[] }
interface SReversal { id: string; paymentId: string; reason: string; requestedBy: string; by: string; at: string }

export interface TrialState {
  version: number; counters: Record<string, number>; actorId: string; branchScope: string | null;
  staff: SStaff[]; branches: SBranch[]; products: Product[]; clients: SClient[]; documents: ClientDocument[]; guarantors: Guarantor[]; collateral: Collateral[];
  applications: SApplication[]; loans: SLoan[]; instalments: SInst[]; payments: SPayment[]; reversals: SReversal[]; reversalRequests: ReversalRequest[];
  writeOffs: SWriteOff[]; recoveries: Omit<Recovery, "loanRef" | "clientName">[]; refunds: Omit<Refund, "loanRef" | "clientName">[];
  reconciliations: (Reconciliation & { branchId: string | null })[]; bankLines: SBankLine[]; entries: SEntry[]; audit: (AuditEntry & { ids: string[] })[]; activity: (ActivityItem & { branchId: string | null })[];
  notes: SNote[]; settings: Setting[]; messages: Message[]; jobs: Job[]; keys: Record<string, { print: string; result: unknown }>;
}
export const stateVersion = 3;
const accounts: { code: string; name: string; kind: "asset" | "liability" | "equity" | "income" | "expense" }[] = [
  { code: "1000", name: "Cash on hand", kind: "asset" }, { code: "1010", name: "Mobile money", kind: "asset" }, { code: "1020", name: "Bank", kind: "asset" },
  { code: "1100", name: "Loan portfolio (principal)", kind: "asset" }, { code: "2000", name: "Client credit", kind: "liability" }, { code: "3000", name: "Opening funding", kind: "equity" },
  { code: "4000", name: "Interest income", kind: "income" }, { code: "4010", name: "Penalty income", kind: "income" }, { code: "4020", name: "Fee income", kind: "income" },
  { code: "4030", name: "Recoveries of written-off loans", kind: "income" }, { code: "5000", name: "Loan loss expense", kind: "expense" },
];
export const ugx = (v: number) => `UGX ${new Intl.NumberFormat("en-UG", { maximumFractionDigits: 0 }).format(v)}`;
export const dayOf = (iso: string) => new Date(Date.parse(iso) + 3 * 3600_000).toISOString().slice(0, 10); // Africa/Kampala is UTC+3 all year
export const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400_000);
const zero = (): Split => ({ principal: 0, interest: 0, penalty: 0 });
const total = (s: Split) => s.principal + s.interest + s.penalty;
const sum = <T>(rows: readonly T[], pick: (row: T) => number) => rows.reduce((a, r) => a + pick(r), 0);
const percentOf = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((1000 * part) / whole) / 10);
const fail = (code: ConstructorParameters<typeof ApiError>[0], message: string): never => { throw new ApiError(code, message); };
const cashAccount = (m: Method): MoneyAccount => (m === "cash" ? "1000" : "1010");
const words = (s: string) => s.replace(/_/g, " ");

function splitEvenly(amount: number, parts: number): number[] {
  const base = Math.floor(amount / parts);
  return Array.from({ length: parts }, (_, i) => (i === parts - 1 ? amount - base * (parts - 1) : base));
}
/** Flat interest as in original Upfund: principal x monthly rate x (days / 30), split equally, the last instalment takes the remainder. */
export function buildQuote(p: Pick<Product, "monthlyRate" | "installments" | "cycleDays" | "processingFee">, amount: number, startOn: string): Quote {
  const interest = Math.round(amount * (p.monthlyRate / 100) * ((p.cycleDays * p.installments) / 30));
  const fee = Math.round(amount * (p.processingFee / 100));
  const principals = splitEvenly(amount, p.installments), interests = splitEvenly(interest, p.installments);
  let balance = amount + interest;
  const schedule = principals.map((principal, i) => {
    const due = interests[i] ?? 0;
    balance -= principal + due;
    return { seq: i + 1, dueOn: addDays(startOn, p.cycleDays * (i + 1)), principal, interest: due, total: principal + due, balance };
  });
  return { principal: amount, interest, fee, paidOut: amount - fee, totalToRepay: amount + interest, schedule };
}
/** Splits a payment over instalments in the chosen order and scope. Returns what each instalment receives and what is left over. */
export function allocate(instalments: { id: string; due: Split; paid: Split }[], amount: number, order: readonly Part[], scope: string) {
  const alloc: Record<string, Split> = {};
  let left = amount;
  const take = (i: { id: string; due: Split; paid: Split }, part: Part) => {
    const got = (alloc[i.id] ??= zero());
    const pay = Math.min(left, i.due[part] - i.paid[part] - got[part]);
    if (pay > 0) { got[part] += pay; left -= pay; }
  };
  if (scope === "installment") for (const i of instalments) for (const part of order) take(i, part);
  else for (const part of order) for (const i of instalments) take(i, part);
  for (const [id, s] of Object.entries(alloc)) if (total(s) === 0) delete alloc[id];
  return { alloc, left };
}

export function emptyState(): TrialState {
  return {
    version: stateVersion, counters: {}, actorId: "", branchScope: null, staff: [], branches: [], products: [], clients: [], documents: [], guarantors: [], collateral: [],
    applications: [], loans: [], instalments: [], payments: [], reversals: [], reversalRequests: [], writeOffs: [], recoveries: [], refunds: [], reconciliations: [], bankLines: [],
    entries: [], audit: [], activity: [], notes: [], settings: [], messages: [], jobs: [], keys: {},
  };
}

/** Every method of the contract, run at once and in order. The adapter around it adds waiting, failures and storage. */
export type EngineApi = { [K in Exclude<keyof WorkspaceApi, "kind" | "page" | "original">]: WorkspaceApi[K] extends (...a: infer A) => Promise<infer R> ? (...a: A) => R : never };

export class TrialEngine implements EngineApi {
  state: TrialState;
  clock: () => number;
  /** While building example records, skip the undo copy that protects a live action. */
  building = false;
  constructor(state: TrialState, clock: () => number = Date.now) { this.state = state; this.clock = clock; }

  // ---------------------------------------------------------------- helpers
  private now() { return new Date(this.clock()).toISOString(); }
  today() { return dayOf(this.now()); }
  private next(kind: string, start: number) { const v = (this.state.counters[kind] ?? start - 1) + 1; this.state.counters[kind] = v; return v; }
  private id(kind: string) { return `${kind}-${String(this.next(`id-${kind}`, 1)).padStart(4, "0")}`; }
  get actor(): SStaff { return this.state.staff.find((s) => s.id === this.state.actorId) ?? fail("UNAUTHENTICATED", "Your session has ended. Sign in again to continue."); }
  private staffOnly() { const a = this.actor; if (!a.active || !a.roles.includes("staff")) fail("FORBIDDEN", "Your access is not active. Ask an administrator."); return a; }
  private need(action: Permission) { const a = this.staffOnly(); if (!allowed(a.roles, action)) fail("FORBIDDEN", "Your role cannot do this."); return a; }
  setting<T>(key: string): T { return this.state.settings.find((s) => s.key === key)?.value as T; }
  /** The branch a person is limited to; null means every branch. */
  scope(): string | null { const a = this.actor; return allowed(a.roles, "allBranches") ? this.state.branchScope : a.branchId; }
  private inScope(branchId: string | null) { const s = this.scope(); return s === null || branchId === null || branchId === s; }
  private client(id: string): SClient { const c = this.state.clients.find((x) => x.id === id); return c && this.inScope(c.branchId) ? c : fail("NOT_FOUND", "This client was not found in your branch."); }
  private loan(id: string): SLoan { const l = this.state.loans.find((x) => x.id === id) ?? fail("NOT_FOUND", "This loan was not found in your branch."); this.client(l.clientId); return l; }
  private application(id: string): SApplication { const a = this.state.applications.find((x) => x.id === id) ?? fail("NOT_FOUND", "This application was not found in your branch."); this.client(a.clientId); return a; }
  private product(id: string): Product { return this.state.products.find((p) => p.id === id) ?? fail("NOT_FOUND", "Product not found."); }
  private branchName(id: string | null) { return this.state.branches.find((b) => b.id === id)?.name ?? "All branches"; }
  private staffName(id: string | null) { return this.state.staff.find((s) => s.id === id)?.name ?? "Staff"; }
  private instIndex: { list: SInst[]; size: number; byLoan: Map<string, SInst[]> } | null = null;
  private insts(loanId: string) {
    const list = this.state.instalments;
    if (this.instIndex?.list !== list || this.instIndex.size !== list.length) {
      const byLoan = new Map<string, SInst[]>();
      for (const i of list) { const own = byLoan.get(i.loanId); if (own) own.push(i); else byLoan.set(i.loanId, [i]); }
      this.instIndex = { list, size: list.length, byLoan };
    }
    return this.instIndex.byLoan.get(loanId) ?? [];
  }
  private reason(text: string | undefined, message: string) { const t = (text ?? "").trim(); if (t.length < 3) fail("VALIDATION", message); return t; }
  private log(action: string, entityType: string, entityRef: string | null, ids: string[], reason: string | null, before: AuditEntry["before"], after: AuditEntry["after"]) {
    this.state.audit.push({ id: this.next("audit", 1), at: this.now(), actorId: this.actor.id, action, entityType, entityRef, reason: reason?.trim() || null, before, after, ids });
  }
  private say(type: string, title: string, detail: string, branchId: string | null) { this.state.activity.push({ id: this.id("act"), type, title, detail, timestamp: this.now(), branchId }); }
  private notify(role: string, title: string, body: string, link: string, branchId: string | null) { this.state.notes.push({ id: this.id("note"), role, title, body, link, at: this.now(), branchId, readBy: [] }); }
  private post(kind: string, memo: string, loanId: string | null, branchId: string | null, sourceRef: string | null, lines: [string, number, number][]) {
    const kept = lines.filter(([, d, c]) => d !== 0 || c !== 0).map(([account, debit, credit]) => ({ account, debit, credit }));
    if (sum(kept, (l) => l.debit) !== sum(kept, (l) => l.credit)) fail("VALIDATION", "The ledger entry does not balance.");
    if (!kept.length) return null;
    const entry: SEntry = { id: this.id("entry"), ref: `JRN-${this.next("journal", 1001)}`, kind, memo, at: this.now(), by: this.actor.id, loanId, branchId, sourceRef, lines: kept };
    this.state.entries.push(entry);
    return entry;
  }
  /** Runs a change completely or not at all. */
  private change<T>(work: () => T): T {
    if (this.building) return work();
    const before = structuredClone(this.state);
    try { return work(); } catch (error) { this.state = before; throw error; }
  }
  /** Runs a money action once per request key. A repeat of the same request returns the first result; a different request on the same key is refused. */
  private once<T>(key: string, name: string, input: unknown, work: () => T): T {
    if ((key ?? "").trim().length < 8) fail("VALIDATION", "Missing request key.");
    const print = `${name}:${JSON.stringify(input)}`;
    const seen = this.state.keys[key];
    if (seen) return seen.print === print ? (seen.result as T) : fail("IDEMPOTENCY_CONFLICT", "This request was already used for something else. Close the form and start again.");
    return this.change(() => { const result = work(); this.state.keys[key] = { print, result }; return result; });
  }
  private stale(thing: string, status: string): never { return fail("STALE_STATE", `${thing} is now ${words(status)}. The latest version is shown; check it and try again.`); }
  private assigned(client: SClient) {
    const a = this.actor;
    if (this.setting<boolean>("assigned_only") !== true || a.roles.some((r) => r === "admin" || r === "manager" || r === "accountant")) return;
    if (client.officerId !== a.id && client.collectorId !== a.id) fail("NOT_ASSIGNED", `${client.displayName} is assigned to someone else, so you cannot record this payment.`);
  }

  // ---------------------------------------------------------------- calculated views
  private due(l: SLoan, on = this.today()) {
    const unpaid = this.insts(l.id).filter((i) => total(i.due) - total(i.paid) > 0);
    const first = unpaid[0];
    const late = l.status === "active" && unpaid.some((i) => addDays(i.dueOn, l.grace) < on);
    return { first, late, days: l.status === "active" && first ? Math.max(0, daysBetween(first.dueOn, on)) : 0 };
  }
  private loanView(l: SLoan): Loan {
    const c = this.state.clients.find((x) => x.id === l.clientId), d = this.due(l), list = this.insts(l.id), w = this.state.writeOffs.find((x) => x.loanId === l.id);
    return {
      id: l.id, ref: l.ref, clientId: l.clientId, clientName: c?.displayName ?? "—", productName: this.product(l.productId).name, principalAmount: l.principal,
      outstandingPrincipal: l.owed.principal, outstandingInterest: l.owed.interest, outstandingPenalty: l.owed.penalty, totalOutstanding: total(l.owed), interestTotal: l.interest,
      status: l.status === "active" ? (d.late ? "overdue" : "active") : l.status, dueDate: list.at(-1)?.dueOn ?? "", disbursedAt: l.at,
      nextDueOn: l.status === "active" ? d.first?.dueOn ?? null : null, nextDueAmount: l.status === "active" && d.first ? total(d.first.due) - total(d.first.paid) : null, daysOverdue: d.days,
      branchName: this.branchName(c?.branchId ?? null), officerId: c?.officerId ?? null, collectorId: c?.collectorId ?? null, credit: l.credit, writtenOff: w?.principal ?? 0,
      recovered: sum(this.state.recoveries.filter((r) => r.loanId === l.id), (r) => r.amount),
    };
  }
  private clientView(c: SClient): Client { const { createdBy: _by, ...rest } = c; return { ...rest, branchName: this.branchName(c.branchId) }; }
  private applicationView(a: SApplication): Application {
    const c = this.state.clients.find((x) => x.id === a.clientId);
    return { id: a.id, ref: a.ref, clientId: a.clientId, clientName: c?.displayName ?? "—", clientKyc: c?.kycStatus ?? "pending", productName: this.product(a.productId).name, requestedAmount: a.amount, status: a.status, createdAt: a.createdAt, createdBy: a.createdBy, decidedBy: a.decidedBy, decisionReason: a.reason, purpose: a.purpose, riskScore: a.risk?.score ?? null };
  }
  private paymentView(p: SPayment): Payment {
    const l = this.state.loans.find((x) => x.id === p.loanId), c = this.state.clients.find((x) => x.id === l?.clientId);
    return { id: p.id, ref: p.ref, loanId: p.loanId, loanRef: l?.ref ?? "—", clientName: c?.displayName ?? "—", amount: p.amount, method: p.method, status: p.status, principal: p.split.principal, interest: p.split.interest, penalty: p.split.penalty, recordedAt: p.at, recordedBy: p.by, reconciliationId: p.reconciliationId };
  }
  private myClients() { return this.state.clients.filter((c) => this.inScope(c.branchId)); }
  private myLoans() { const ids = new Set(this.myClients().map((c) => c.id)); return this.state.loans.filter((l) => ids.has(l.clientId)); }
  private myPayments() { const ids = new Set(this.myLoans().map((l) => l.id)); return this.state.payments.filter((p) => ids.has(p.loanId)); }
  private myEntries() { return this.state.entries.filter((e) => this.inScope(e.branchId)); }
  private branchOf(l: SLoan) { return this.state.clients.find((c) => c.id === l.clientId)?.branchId ?? null; }

  // ---------------------------------------------------------------- reads
  me(): Me { const a = this.actor; return { userId: a.id, email: a.email, name: a.name, roles: a.active ? [...a.roles] : [], branchId: this.scope() }; }
  page<K extends ListName>(name: K, query: ListQuery): Page<ListRows[K]> {
    const src: ListSource = {};
    for (const list of sourcesFor(name, query)) Object.assign(src, { [list]: this[list]() });
    return pageOf(name, src, query);
  }
  products(): Product[] { this.staffOnly(); return [...this.state.products].sort((a, b) => a.name.localeCompare(b.name)); }
  clients(): Client[] { this.staffOnly(); return this.myClients().map((c) => this.clientView(c)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }
  applications(): Application[] { this.staffOnly(); const ids = new Set(this.myClients().map((c) => c.id)); return this.state.applications.filter((a) => ids.has(a.clientId)).map((a) => this.applicationView(a)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)); }
  loans(): Loan[] { this.staffOnly(); return this.myLoans().map((l) => this.loanView(l)).sort((a, b) => b.disbursedAt.localeCompare(a.disbursedAt)); }
  payments(): Payment[] { this.staffOnly(); return this.myPayments().map((p) => this.paymentView(p)).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt)); }
  calendar(): Instalment[] {
    this.staffOnly();
    const today = this.today(), open = new Map(this.myLoans().filter((l) => l.status === "active").map((l) => [l.id, l]));
    return this.state.instalments.flatMap((i) => {
      const l = open.get(i.loanId);
      if (!l || total(i.due) - total(i.paid) <= 0) return [];
      return [{ id: i.id, loanId: l.id, loanRef: l.ref, clientName: this.state.clients.find((c) => c.id === l.clientId)?.displayName ?? "—", seq: i.seq, dueOn: i.dueOn, amountDue: total(i.due), amountPaid: total(i.paid), principalDue: i.due.principal, interestDue: i.due.interest, penaltyDue: i.due.penalty, state: this.instalmentState(i, l, today) }];
    }).sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  }
  private instalmentState(i: SInst, l: SLoan, today = this.today()): Instalment["state"] {
    if (total(i.due) - total(i.paid) <= 0) return "paid";
    if (l.status !== "active") return "closed";
    return addDays(i.dueOn, l.grace) < today ? "overdue" : i.dueOn < today ? "late" : "upcoming";
  }
  reconciliations(): Reconciliation[] { this.staffOnly(); return this.state.reconciliations.filter((r) => this.inScope(r.branchId)).map(({ branchId: _b, ...r }) => r).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)); }
  notifications(): NotificationItem[] {
    const a = this.staffOnly();
    return this.state.notes.filter((n) => (a.roles.includes(n.role) || a.roles.includes("admin")) && this.inScope(n.branchId)).map((n) => ({ id: n.id, title: n.title, body: n.body, link: n.link, createdAt: n.at, read: n.readBy.includes(a.id) })).sort((x, y) => y.createdAt.localeCompare(x.createdAt)).slice(0, 60);
  }
  audit(): AuditEntry[] { this.need("viewFinance"); const hidden = new Set([...this.state.clients.filter((c) => !this.inScope(c.branchId)).map((c) => c.id), ...this.state.reconciliations.filter((r) => !this.inScope(r.branchId)).map((r) => r.id)]); return this.state.audit.filter((a) => !a.ids.some((x) => hidden.has(x))).map(({ ids: _ids, ...a }) => a).sort((a, b) => b.id - a.id); }
  private trail(...ids: string[]): AuditEntry[] { return this.state.audit.filter((a) => a.ids.some((x) => ids.includes(x))).map(({ ids: _ids, ...a }) => a).sort((a, b) => b.id - a.id); }
  journal(): JournalLine[] {
    this.need("viewFinance");
    let id = 0;
    return this.myEntries().flatMap((e) => e.lines.map((l) => ({ id: ++id, ref: e.ref, kind: e.kind, memo: e.memo, createdAt: e.at, accountCode: l.account, accountName: accounts.find((a) => a.code === l.account)?.name ?? l.account, debit: l.debit, credit: l.credit, sourceRef: e.sourceRef, loanId: e.loanId, by: e.by }))).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id - b.id);
  }
  private balances(entries: SEntry[]) {
    const map = new Map<string, { debit: number; credit: number }>();
    for (const e of entries) for (const l of e.lines) { const t = map.get(l.account) ?? { debit: 0, credit: 0 }; t.debit += l.debit; t.credit += l.credit; map.set(l.account, t); }
    return map;
  }
  finance(): FinanceCheck {
    this.need("viewFinance");
    const entries = this.myEntries(), b = this.balances(entries), at = (code: string) => b.get(code) ?? { debit: 0, credit: 0 };
    const debit = sum([...b.values()], (x) => x.debit), credit = sum([...b.values()], (x) => x.credit), loans = this.myLoans();
    const ledger = at("1100").debit - at("1100").credit, owed = sum(loans, (l) => l.owed.principal), interest = sum(this.myPayments().filter((p) => p.status === "posted"), (p) => p.split.interest);
    return {
      as_at: this.now(), accounts: accounts.map((a) => ({ ...a, debit: at(a.code).debit, credit: at(a.code).credit, balance: at(a.code).debit - at(a.code).credit })), total_debit: debit, total_credit: credit,
      portfolio_ledger: ledger, portfolio_loans: owed, portfolio_difference: ledger - owed, trial_balance_difference: debit - credit,
      unbalanced_entries: entries.filter((e) => sum(e.lines, (l) => l.debit) !== sum(e.lines, (l) => l.credit)).length, interest_difference: at("4000").credit - at("4000").debit - interest,
    };
  }
  financials({ from, to }: { from: string; to: string }): Financials {
    this.need("viewFinance");
    if (from > to) fail("VALIDATION", "The start date must be before the end date.");
    const all = this.myEntries().filter((e) => dayOf(e.at) <= to), during = this.balances(all.filter((e) => dayOf(e.at) >= from)), upTo = this.balances(all);
    const rows = (kind: string, source: typeof during, sign: 1 | -1) => accounts.filter((a) => a.kind === kind).map((a) => { const t = source.get(a.code) ?? { debit: 0, credit: 0 }; return { code: a.code, name: a.name, amount: sign * (t.debit - t.credit) || 0 }; });
    const income = rows("income", during, -1), expenses = rows("expense", during, 1);
    const kept = sum(rows("income", upTo, -1), (r) => r.amount) - sum(rows("expense", upTo, 1), (r) => r.amount);
    const assets = rows("asset", upTo, 1), liabilities = rows("liability", upTo, -1), equity = [...rows("equity", upTo, -1), { code: "—", name: "Surplus to date", amount: kept }];
    return { from, to, income, expenses, surplus: sum(income, (r) => r.amount) - sum(expenses, (r) => r.amount), assets, liabilities, equity, difference: sum(assets, (r) => r.amount) - sum(liabilities, (r) => r.amount) - sum(equity, (r) => r.amount) };
  }
  settings(): Setting[] { this.staffOnly(); return [...this.state.settings].sort((a, b) => a.key.localeCompare(b.key)); }
  reversalRequests(): ReversalRequest[] { this.staffOnly(); const ids = new Set(this.myPayments().map((p) => p.id)); return this.state.reversalRequests.filter((r) => ids.has(r.paymentId)); }
  directory(): Record<string, string> { this.staffOnly(); return Object.fromEntries(this.state.staff.map((s) => [s.id, s.name])); }
  team(): TeamMember[] { this.staffOnly(); return this.state.staff.map((s) => ({ ...s, roles: [...s.roles] })); }
  /** Fixed example wording: the demo never asks the AI. */
  overdueText(figures: OverdueFigures): string | null { this.staffOnly(); return exampleSummary(figures); }
  activity(): ActivityItem[] { this.staffOnly(); return this.state.activity.filter((a) => this.inScope(a.branchId)).map(({ branchId: _b, ...a }) => a).reverse().slice(0, 40); }
  branches(): Branch[] {
    this.staffOnly();
    return this.state.branches.map((b) => {
      const ids = new Set(this.state.clients.filter((c) => c.branchId === b.id).map((c) => c.id));
      return { ...b, clients: ids.size, balance: sum(this.state.loans.filter((l) => l.status === "active" && ids.has(l.clientId)), (l) => l.owed.principal) };
    });
  }
  jobs(): Job[] { this.staffOnly(); return this.state.jobs; }
  messages(): Message[] { this.staffOnly(); const ids = new Set(this.myClients().map((c) => c.id)); return this.state.messages.filter((m) => ids.has(m.clientId)).reverse(); }

  summary(): Summary {
    this.staffOnly();
    const today = this.today(), month = today.slice(0, 7), loans = this.myLoans(), views = loans.map((l) => this.loanView(l)), open = views.filter((v) => v.status === "active" || v.status === "overdue");
    const paid = this.myPayments().filter((p) => p.status === "posted" && p.method !== "credit"), apps = this.applications();
    const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(`${month}-15T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 5 + i); return d.toISOString().slice(0, 7); });
    const inMonth = (m: string | undefined) => sum(paid.filter((p) => dayOf(p.at).slice(0, 7) === m), (p) => p.amount);
    const balance = sum(open, (v) => v.outstandingPrincipal), overdue = open.filter((v) => v.status === "overdue"), waiting = paid.filter((p) => !p.reconciliationId);
    const older = (days: number) => percentOf(sum(open.filter((v) => v.daysOverdue > days), (v) => v.outstandingPrincipal), balance);
    const aged = (from: number, to: number) => sum(overdue.filter((v) => v.daysOverdue >= from && v.daysOverdue <= to), (v) => v.outstandingPrincipal);
    const count = (s: ApplicationStatus) => apps.filter((a) => a.status === s).length;
    const mix = new Map<string, { name: string; outstanding: number; loans: number }>();
    for (const v of open) { const m = mix.get(v.productName) ?? { name: v.productName, outstanding: 0, loans: 0 }; m.outstanding += v.outstandingPrincipal; m.loans += 1; mix.set(v.productName, m); }
    const ids = new Set(loans.map((l) => l.id));
    return {
      as_at: this.now(), balance, interest_outstanding: sum(open, (v) => v.outstandingInterest), penalty_outstanding: sum(open, (v) => v.outstandingPenalty), open_loans: open.length,
      total_disbursed: sum(loans, (l) => l.principal), collected_this_month: inMonth(months[5]), collected_last_month: inMonth(months[4]),
      on_time_percent: open.length ? percentOf(open.length - overdue.length, open.length) : null, in_review: count("submitted") + count("under_review"), ready_to_pay_out: count("approved"),
      due_this_week: open.filter((v) => v.status === "active" && v.nextDueOn && v.nextDueOn >= today && v.nextDueOn <= addDays(today, 7)).length,
      overdue_count: overdue.length, overdue_amount: sum(overdue, (v) => v.outstandingPrincipal), kyc_waiting: this.myClients().filter((c) => c.kycStatus === "submitted").length,
      unreconciled_count: waiting.length, unreconciled_amount: sum(waiting, (p) => p.amount), reconciliations_waiting: this.reconciliations().filter((r) => r.status === "matched" || r.status === "variance").length,
      written_off_total: sum(this.state.writeOffs.filter((w) => ids.has(w.loanId)), (w) => w.principal), par: { "30": older(30), "60": older(60), "90": older(90) },
      ageing: { "1-7": aged(1, 7), "8-30": aged(8, 30), "31-90": aged(31, 90), "90+": aged(91, 1e9) },
      monthly_flow: months.map((m) => ({ month: new Date(`${m}-15T00:00:00Z`).toLocaleString("en-GB", { month: "short", timeZone: "UTC" }), disbursed: sum(loans.filter((l) => dayOf(l.at).slice(0, 7) === m), (l) => l.principal), collected: inMonth(m) })),
      product_mix: [...mix.values()].sort((a, b) => b.outstanding - a.outstanding),
      pipeline: { draft: count("draft"), submitted: count("submitted"), under_review: count("under_review"), approved: count("approved"), disbursed: count("disbursed"), declined: count("declined") },
    };
  }
  /** Portfolio at risk as it stood at the end of each day, from the payments and reversals recorded by then. */
  parTrend(range: ParRange): ParPoint[] {
    this.staffOnly();
    const [points, step] = range === "weeks" ? [12, 7] : [30, 1], today = this.today(), loans = this.myLoans();
    const byInst = new Map<string, { from: string; until: string | null; split: Split }[]>();
    for (const p of this.state.payments) for (const [id, split] of Object.entries(p.alloc)) byInst.set(id, [...(byInst.get(id) ?? []), { from: dayOf(p.at), until: p.reversedAt ? dayOf(p.reversedAt) : null, split }]);
    const lists = new Map<string, SInst[]>();
    for (const i of this.state.instalments) lists.set(i.loanId, [...(lists.get(i.loanId) ?? []), i]);
    return Array.from({ length: points + 1 }, (_, k) => addDays(today, -(points - k) * step)).map((d) => {
      let open = 0, balance = 0; const risk = [0, 0, 0];
      for (const l of loans) {
        if (dayOf(l.at) > d || (l.closedAt && dayOf(l.closedAt) <= d)) continue;
        let left = 0, oldest: string | null = null;
        for (const i of lists.get(l.id) ?? []) {
          const got = (byInst.get(i.id) ?? []).filter((p) => p.from <= d && (!p.until || p.until > d));
          left += i.due.principal - sum(got, (g) => g.split.principal);
          if (total(i.due) - sum(got, (g) => total(g.split)) > 0 && !oldest) oldest = i.dueOn;
        }
        const age = oldest ? daysBetween(oldest, d) : 0;
        open += 1; balance += left;
        [30, 60, 90].forEach((limit, n) => { if (age > limit) risk[n] = (risk[n] ?? 0) + left; });
      }
      const share = (n: number) => (balance === 0 ? null : percentOf(risk[n] ?? 0, balance));
      return { date: d, label: new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" }), open_loans: open, balance, par30: share(0), par60: share(1), par90: share(2) };
    });
  }
  scorecard(): ScoreRow[] {
    this.staffOnly();
    const loans = this.myLoans(), paid = this.myPayments().filter((p) => p.status === "posted" && p.method !== "credit");
    const people = new Set([...loans.map((l) => l.by), ...paid.map((p) => p.by)]);
    return this.state.staff.filter((s) => people.has(s.id)).map((s) => {
      const book = loans.filter((l) => l.status === "active" && (l.by === s.id || this.state.applications.find((a) => a.id === l.applicationId)?.createdBy === s.id || paid.some((p) => p.loanId === l.id && p.by === s.id))).map((l) => this.loanView(l));
      const amount = sum(book, (l) => l.outstandingPrincipal), mine = paid.filter((p) => p.by === s.id), out = loans.filter((l) => l.by === s.id);
      return {
        id: s.id, name: s.name, roles: [...s.roles], book_loans: book.length, book_amount: amount, par30: amount ? percentOf(sum(book.filter((l) => l.daysOverdue > 30), (l) => l.outstandingPrincipal), amount) : null,
        on_time_percent: book.length ? percentOf(book.filter((l) => l.status === "active").length, book.length) : null, collected: sum(mine, (p) => p.amount), payments: mine.length, paid_out: sum(out, (l) => l.principal), paid_out_loans: out.length,
      };
    }).sort((a, b) => b.book_amount - a.book_amount || b.collected - a.collected);
  }
  allocationExample(scope: string, amount: number, penalty: number): AllocationResult[] {
    return allocationOrders.map((order) => {
      const p = splitEvenly(exampleLoan.principal, exampleLoan.installments), i = splitEvenly(exampleLoan.interest, exampleLoan.installments);
      const { alloc, left } = allocate(p.map((principal, n) => ({ id: String(n), due: { principal, interest: i[n] ?? 0, penalty: n === 0 ? penalty : 0 }, paid: zero() })), amount, order, scope);
      const got = (part: Part) => sum(Object.values(alloc), (a) => a[part]);
      const l = { principal_left: exampleLoan.principal - got("principal"), interest_left: exampleLoan.interest - got("interest"), penalty_left: penalty - got("penalty") };
      return { principal: got("principal"), interest: got("interest"), penalty: got("penalty"), unapplied: left, ...l, closes_all_components: l.principal_left + l.interest_left + l.penalty_left === 0, closes_principal_only: l.principal_left === 0 };
    });
  }
  statement(loanId: string): Statement {
    this.staffOnly();
    const l = this.loan(loanId), w = this.state.writeOffs.find((x) => x.loanId === loanId);
    let running = 0;
    return {
      as_at: this.now(),
      schedule: this.insts(loanId).map((i) => ({ id: i.id, seq: i.seq, due_on: i.dueOn, amount_due: total(i.due), amount_paid: total(i.paid), principal_due: i.due.principal, interest_due: i.due.interest, penalty_due: i.due.penalty, state: this.instalmentState(i, l) })),
      payments: this.state.payments.filter((p) => p.loanId === loanId).map((p) => { if (p.status === "posted") running += p.amount; return { id: p.id, ref: p.ref, amount: p.amount, method: p.method, status: p.status, principal: p.split.principal, interest: p.split.interest, penalty: p.split.penalty, recorded_at: p.at, reconciliation_id: p.reconciliationId, paid_to_date: running }; }),
      write_off: w ? { reason: w.reason, principal_written_off: w.principal, created_at: w.at } : null,
    };
  }
  loanRecord(loanId: string): LoanRecord {
    this.staffOnly();
    const l = this.loan(loanId), w = this.state.writeOffs.find((x) => x.loanId === loanId);
    const events: { at: string; ref: string; text: string; charged: number; paid: number }[] = [{ at: l.at, ref: l.ref, text: "Loan paid out", charged: l.principal, paid: 0 }, { at: l.at, ref: l.ref, text: "Interest for the whole term", charged: l.interest, paid: 0 }];
    for (const a of this.state.audit) if (a.action === "loan.late_fee" && a.ids.includes(loanId)) events.push({ at: a.at, ref: l.ref, text: `Late fee, instalment ${String(a.after?.["installment"] ?? "")}`, charged: Number(a.after?.["fee"] ?? 0), paid: 0 });
    for (const p of this.state.payments.filter((x) => x.loanId === loanId)) {
      events.push({ at: p.at, ref: p.ref, text: p.method === "credit" ? "Client credit used" : `Payment, ${words(p.method)}`, charged: 0, paid: p.amount - p.over });
      if (p.reversedAt) events.push({ at: p.reversedAt, ref: p.ref, text: "Payment reversed", charged: p.amount - p.over, paid: 0 });
    }
    if (w) events.push({ at: w.at, ref: l.ref, text: "Written off", charged: 0, paid: w.principal + w.interest + w.penalty });
    let balance = 0;
    return {
      loan: this.loanView(l), rows: events.map((e, i) => ({ e, i })).sort((a, b) => a.e.at.localeCompare(b.e.at) || a.i - b.i).map(({ e }, i) => { balance += e.charged - e.paid; return { id: `row-${i}`, ...e, balance }; }),
      payout: { method: l.method, reference: l.reference, fee: l.fee, by: this.staffName(l.by), approvedBy: this.staffName(l.approvedBy) },
      guarantors: this.state.guarantors.filter((g) => g.clientId === l.clientId), collateral: this.state.collateral.filter((c) => c.clientId === l.clientId), recoveries: this.recoveryViews().filter((r) => r.loanId === loanId),
    };
  }
  clientRecord(clientId: string): ClientRecord {
    this.staffOnly();
    const c = this.client(clientId), loans = this.state.loans.filter((l) => l.clientId === c.id), views = loans.map((l) => this.loanView(l)), ids = loans.map((l) => l.id);
    return {
      client: this.clientView(c), documents: this.state.documents.filter((d) => d.clientId === c.id).reverse(), guarantors: this.state.guarantors.filter((g) => g.clientId === c.id), collateral: this.state.collateral.filter((x) => x.clientId === c.id),
      messages: this.state.messages.filter((m) => m.clientId === c.id).reverse(), activity: this.trail(c.id), owed: sum(views, (l) => l.totalOutstanding), overdue: sum(views.filter((l) => l.status === "overdue"), (l) => l.totalOutstanding),
      repaid: sum(this.state.payments.filter((p) => ids.includes(p.loanId) && p.status === "posted" && p.method !== "credit"), (p) => p.amount), credit: sum(loans, (l) => l.credit), nextDueOn: views.map((l) => l.nextDueOn).filter((d): d is string => !!d).sort()[0] ?? null,
    };
  }
  applicationRecord(id: string): ApplicationRecord {
    this.staffOnly();
    const a = this.application(id), quote = buildQuote(this.product(a.productId), a.amount, this.today()), left = a.risk ? a.risk.monthlyIncome - a.risk.monthlyExpenses - a.risk.otherDebt : 0;
    const monthly = quote.totalToRepay / Math.max(1, (this.product(a.productId).cycleDays * this.product(a.productId).installments) / 30);
    return { application: this.applicationView(a), risk: a.risk ? { ...a.risk, instalmentShare: left > 0 ? percentOf(monthly, left) : null } : null, timeline: this.trail(a.id), quote, loanId: this.state.loans.find((l) => l.applicationId === a.id)?.id ?? null };
  }
  receipt(paymentId: string): Receipt {
    this.staffOnly();
    const p = this.state.payments.find((x) => x.id === paymentId) ?? fail("NOT_FOUND", "Receipt not found."), l = this.loan(p.loanId), c = this.client(l.clientId);
    return { ref: p.ref, status: p.status, clientName: c.displayName, clientRef: c.externalRef, loanRef: l.ref, branchName: this.branchName(c.branchId), amount: p.amount, method: p.method, ...p.split, credit: p.over, balanceAfter: p.balanceAfter, recordedAt: p.at, recordedBy: this.staffName(p.by) };
  }
  quote(d: { productId: string; amount: number; startOn: string }): Quote {
    this.staffOnly();
    const p = this.product(d.productId);
    if (!Number.isInteger(d.amount) || d.amount < p.minAmount || d.amount > p.maxAmount) fail("VALIDATION", `${p.name} allows ${ugx(p.minAmount)} to ${ugx(p.maxAmount)}.`);
    return buildQuote(p, d.amount, d.startOn);
  }
  private named<T extends { loanId: string }>(r: T) { const l = this.state.loans.find((x) => x.id === r.loanId); return { ...r, loanRef: l?.ref ?? "—", clientName: this.state.clients.find((c) => c.id === l?.clientId)?.displayName ?? "—" }; }
  private recoveryViews(): Recovery[] { const ids = new Set(this.myLoans().map((l) => l.id)); return this.state.recoveries.filter((r) => ids.has(r.loanId)).map((r) => this.named(r)).reverse(); }
  corrections(): Corrections {
    this.staffOnly();
    const loans = this.myLoans(), ids = new Set(loans.map((l) => l.id)), pay = new Map(this.myPayments().map((p) => [p.id, p]));
    const row = (paymentId: string, id: string, reason: string, status: "waiting" | "reversed", requestedBy: string, at: string) => { const p = pay.get(paymentId); return p ? [{ id, paymentId, paymentRef: p.ref, loanId: p.loanId, clientName: this.named({ loanId: p.loanId }).clientName, amount: p.amount, reason, status, requestedBy, at }] : []; };
    const writeOffs: WriteOff[] = this.state.writeOffs.filter((w) => ids.has(w.loanId)).map((w) => { const x = this.named(w); return { id: w.id, loanId: w.loanId, loanRef: x.loanRef, clientName: x.clientName, principal: w.principal, interestWaived: w.interest, penaltyWaived: w.penalty, daysOverdue: w.days, reason: w.reason, at: w.at, recovered: sum(this.state.recoveries.filter((r) => r.loanId === w.loanId), (r) => r.amount) }; }).reverse();
    return {
      reversals: [...this.state.reversalRequests.flatMap((r) => row(r.paymentId, `ask-${r.paymentId}`, r.reason, "waiting", r.requestedBy, r.requestedAt)), ...this.state.reversals.flatMap((r) => row(r.paymentId, r.id, r.reason, "reversed", r.by, r.at)).reverse()],
      writeOffs, recoveries: this.recoveryViews(), refunds: this.state.refunds.filter((r) => ids.has(r.loanId)).map((r) => this.named(r)).reverse(),
      credits: loans.filter((l) => l.credit > 0).map((l) => ({ loanId: l.id, loanRef: l.ref, clientId: l.clientId, clientName: this.named({ loanId: l.id }).clientName, amount: l.credit, held: this.held(l.id) })),
    };
  }
  private held(loanId: string) { return sum(this.state.refunds.filter((r) => r.loanId === loanId && r.status === "requested"), (r) => r.amount); }
  bank(): BankView {
    this.need("manageBank");
    const used = new Set(this.state.bankLines.filter((l) => l.entryRef).map((l) => `${l.account}|${l.entryRef}`));
    const moves = this.state.entries.filter((e) => e.kind !== "opening").flatMap((e) => (["1000", "1010", "1020"] as const).flatMap((account) => { const amount = sum(e.lines.filter((l) => l.account === account), (l) => l.debit - l.credit); return amount ? [{ ref: e.ref, account, date: dayOf(e.at), text: e.memo, amount }] : []; }));
    const free = moves.filter((m) => m.account !== "1000" && !used.has(`${m.account}|${m.ref}`)), b = this.balances(this.state.entries), opening = this.balances(this.state.entries.filter((e) => e.kind === "opening"));
    const net = (map: typeof b, code: string) => { const t = map.get(code) ?? { debit: 0, credit: 0 }; return t.debit - t.credit; };
    const claimed = new Set<string>();
    const lines = [...this.state.bankLines].sort((x, y) => y.date.localeCompare(x.date)).map((l) => {
      const match = l.status === "unmatched" ? free.find((m) => m.account === l.account && m.amount === l.amount && Math.abs(daysBetween(m.date, l.date)) <= 3 && !claimed.has(`${m.account}|${m.ref}`)) : undefined;
      if (match) claimed.add(`${match.account}|${match.ref}`);
      return { ...l, suggestion: match?.ref ?? null };
    });
    return {
      lines, entries: free.sort((x, y) => y.date.localeCompare(x.date)),
      accounts: (["1000", "1010", "1020"] as const).map((code) => {
        const own = this.state.bankLines.filter((l) => l.account === code), ledger = net(b, code), statement = code === "1000" ? null : net(opening, code) + sum(own, (l) => l.amount);
        return { code, name: accounts.find((a) => a.code === code)?.name ?? code, ledger, statement, difference: statement === null ? null : statement - ledger, unmatchedLines: own.filter((l) => l.status === "unmatched").length, unmatchedEntries: free.filter((m) => m.account === code).length };
      }),
    };
  }

  // ---------------------------------------------------------------- clients and identity
  registerClient(d: { displayName: string; externalRef: string; location: string; phone: string; nationalId: string }): string {
    const a = this.need("addClient"), name = d.displayName.trim(), ref = d.externalRef.trim(), location = d.location.trim();
    if (name.length < 2 || ref.length < 2 || location.length < 2) fail("VALIDATION", "Name, reference and location are required.");
    if (this.state.clients.some((c) => c.externalRef.toLowerCase() === ref.toLowerCase())) fail("DUPLICATE", `A client with reference ${ref} already exists.`);
    return this.change(() => {
      const branchId = this.scope() ?? a.branchId ?? this.state.branches[0]?.id ?? "", id = this.id("client");
      this.state.clients.push({ id, displayName: name, externalRef: ref, location, phone: d.phone.trim() || null, nationalId: d.nationalId.trim() || null, createdAt: this.now(), createdBy: a.id, kycStatus: "pending", kycDocumentType: null, kycDocumentRef: null, kycSubmittedBy: null, kycNote: null, branchId, officerId: a.roles.includes("officer") ? a.id : null, collectorId: null });
      this.log("client.created", "client", ref, [id], null, null, { name, location, kyc_status: "pending" });
      this.say("client", "New client added", `${name} · ${location}`, branchId);
      return id;
    });
  }
  submitKyc(d: { clientId: string; documentType: string; documentRef: string; fileName?: string; expiresOn?: string }): string {
    const a = this.need("submitKyc"), c = this.client(d.clientId), ref = d.documentRef.trim();
    if (d.documentType.trim().length < 2 || ref.length < 3) fail("VALIDATION", "Document type and number are required.");
    if (c.kycStatus !== "pending" && c.kycStatus !== "rejected") this.stale("This identity check", c.kycStatus);
    if (d.expiresOn && d.expiresOn < this.today()) fail("VALIDATION", "This document has expired.");
    return this.change(() => {
      const before = c.kycStatus;
      Object.assign(c, { kycStatus: "submitted", kycDocumentType: d.documentType.trim(), kycDocumentRef: ref, kycSubmittedBy: a.id, kycNote: null });
      this.state.documents.push({ id: this.id("doc"), clientId: c.id, kind: d.documentType.trim(), number: ref, fileName: d.fileName ?? null, expiresOn: d.expiresOn || null, status: "submitted", uploadedAt: this.now(), uploadedBy: a.id, note: null, identity: true });
      this.log("kyc.submitted", "client", c.externalRef, [c.id], null, { kyc_status: before }, { kyc_status: "submitted", document_type: d.documentType });
      this.say("review", "Identity documents submitted", c.displayName, c.branchId);
      this.notify("manager", "Identity check waiting", `${c.displayName} · ${d.documentType}`, "/kyc", c.branchId);
      return "submitted";
    });
  }
  decideKyc(d: { clientId: string; approve: boolean; note: string }): string {
    const a = this.need("decideKyc"), c = this.client(d.clientId);
    if (c.kycStatus !== "submitted") this.stale("This identity check", c.kycStatus);
    if (this.setting("distinct_kyc_decider") === true && c.kycSubmittedBy === a.id) fail("SEPARATION_OF_DUTIES", "Someone else must check documents you submitted.");
    if (!d.approve) this.reason(d.note, "Give a reason for rejecting.");
    return this.change(() => {
      const to = d.approve ? "verified" : "rejected";
      Object.assign(c, { kycStatus: to, kycNote: d.note.trim() || null });
      for (const doc of this.state.documents) if (doc.clientId === c.id && doc.identity && doc.status === "submitted") Object.assign(doc, { status: to, note: d.note.trim() || null });
      this.log(`kyc.${to}`, "client", c.externalRef, [c.id], d.note, { kyc_status: "submitted" }, { kyc_status: to });
      this.say("review", `Identity ${to}`, c.displayName, c.branchId);
      this.notify("officer", `Identity ${to}`, c.displayName, "/clients", c.branchId);
      return to;
    });
  }
  addDocument(d: { clientId: string; kind: string; number: string; fileName: string | null; expiresOn: string | null }): void {
    const a = this.need("submitKyc"), c = this.client(d.clientId);
    if (d.kind.trim().length < 2) fail("VALIDATION", "Choose the kind of document.");
    if (!d.fileName && d.number.trim().length < 3) fail("VALIDATION", "Add a file or a document number.");
    if (d.expiresOn && d.expiresOn < this.today()) fail("VALIDATION", "This document has expired.");
    this.change(() => {
      this.state.documents.push({ id: this.id("doc"), clientId: c.id, kind: d.kind, number: d.number.trim(), fileName: d.fileName, expiresOn: d.expiresOn || null, status: "submitted", uploadedAt: this.now(), uploadedBy: a.id, note: null, identity: false });
      this.log("document.added", "client", c.externalRef, [c.id], null, null, { document: d.kind });
    });
  }
  reviewDocument(d: { id: string; approve: boolean; note: string }): void {
    const a = this.need("decideKyc"), doc = this.state.documents.find((x) => x.id === d.id) ?? fail("NOT_FOUND", "Document not found."), c = this.client(doc.clientId);
    if (doc.identity) fail("INVALID_TRANSITION", "Decide identity documents from the identity check.");
    if (doc.status !== "submitted") this.stale("This document", doc.status);
    if (this.setting("distinct_kyc_decider") === true && doc.uploadedBy === a.id) fail("SEPARATION_OF_DUTIES", "Someone else must check documents you submitted.");
    if (!d.approve) this.reason(d.note, "Give a reason for rejecting.");
    this.change(() => { Object.assign(doc, { status: d.approve ? "verified" : "rejected", note: d.note.trim() || null }); this.log(`document.${doc.status}`, "client", c.externalRef, [c.id], d.note, { status: "submitted" }, { document: doc.kind, status: doc.status }); });
  }
  addGuarantor(d: { clientId: string; name: string; relationship: string; phone: string }): void {
    this.need("manageSecurity"); const c = this.client(d.clientId);
    if (d.name.trim().length < 2 || d.relationship.trim().length < 2 || d.phone.trim().length < 7) fail("VALIDATION", "Name, relationship and phone are required.");
    this.change(() => { this.state.guarantors.push({ id: this.id("guar"), clientId: c.id, name: d.name.trim(), relationship: d.relationship.trim(), phone: d.phone.trim(), status: "pending" }); this.log("guarantor.added", "client", c.externalRef, [c.id], null, null, { guarantor: d.name.trim() }); });
  }
  setGuarantor(d: { id: string; action: "confirm" | "remove" }): void {
    this.need("manageSecurity"); const g = this.state.guarantors.find((x) => x.id === d.id) ?? fail("NOT_FOUND", "Guarantor not found."), c = this.client(g.clientId);
    if (d.action === "remove" && this.state.loans.some((l) => l.clientId === c.id && l.status === "active")) fail("NOT_ELIGIBLE", "A guarantor cannot be removed while the client has an open loan.");
    this.change(() => { if (d.action === "confirm") g.status = "confirmed"; else this.state.guarantors = this.state.guarantors.filter((x) => x.id !== g.id); this.log(`guarantor.${d.action === "confirm" ? "confirmed" : "removed"}`, "client", c.externalRef, [c.id], null, null, { guarantor: g.name }); });
  }
  addCollateral(d: { clientId: string; kind: string; description: string; value: number }): void {
    this.need("manageSecurity"); const c = this.client(d.clientId);
    if (d.description.trim().length < 3 || !(d.value > 0)) fail("VALIDATION", "Describe the item and enter its value.");
    this.change(() => { this.state.collateral.push({ id: this.id("coll"), clientId: c.id, kind: d.kind, description: d.description.trim(), value: Math.round(d.value), status: "held" }); this.log("collateral.added", "client", c.externalRef, [c.id], null, null, { item: d.description.trim(), value: d.value }); });
  }
  releaseCollateral(id: string): void {
    this.need("decideKyc"); const x = this.state.collateral.find((y) => y.id === id) ?? fail("NOT_FOUND", "Item not found."), c = this.client(x.clientId);
    if (x.status !== "held") this.stale("This item", x.status);
    if (this.state.loans.some((l) => l.clientId === c.id && l.status === "active")) fail("NOT_ELIGIBLE", "Collateral stays held until the client's open loans are repaid.");
    this.change(() => { x.status = "released"; this.log("collateral.released", "client", c.externalRef, [c.id], null, { status: "held" }, { item: x.description, status: "released" }); });
  }

  // ---------------------------------------------------------------- applications
  createApplication(d: { clientId: string; productId: string; requestedAmount: number; purpose?: string }): string {
    const a = this.need("createApplication"), c = this.client(d.clientId), p = this.product(d.productId);
    if (!Number.isInteger(d.requestedAmount) || d.requestedAmount <= 0) fail("VALIDATION", "Enter a whole amount in shillings.");
    if (!p.active) fail("VALIDATION", "This product is no longer offered.");
    if (d.requestedAmount < p.minAmount || d.requestedAmount > p.maxAmount) fail("VALIDATION", `${p.name} allows ${ugx(p.minAmount)} to ${ugx(p.maxAmount)}.`);
    return this.change(() => {
      const id = this.id("app"), ref = `APP-${this.next("app", 2501)}`;
      this.state.applications.push({ id, ref, clientId: c.id, productId: p.id, amount: d.requestedAmount, purpose: d.purpose?.trim() || null, status: "draft", createdAt: this.now(), createdBy: a.id, decidedBy: null, decidedAt: null, reason: null, risk: null });
      this.log("application.created", "application", ref, [id, c.id], null, null, { status: "draft", amount: d.requestedAmount, product: p.code });
      this.say("application", "Draft application created", `${c.displayName} · ${p.name} · ${ugx(d.requestedAmount)}`, c.branchId);
      return id;
    });
  }
  saveRisk(d: { applicationId: string; monthlyIncome: number; monthlyExpenses: number; otherDebt: number; score: number; note: string }): void {
    const actor = this.need("assessRisk"), a = this.application(d.applicationId);
    if (a.status !== "submitted" && a.status !== "under_review") this.stale("This application", a.status);
    if (!(d.monthlyIncome > 0) || d.monthlyExpenses < 0 || d.otherDebt < 0) fail("VALIDATION", "Enter the client's monthly income and expenses.");
    if (![1, 2, 3, 4, 5].includes(d.score)) fail("VALIDATION", "Choose a score from 1 to 5.");
    const note = this.reason(d.note, "Add a short note on what you checked.");
    this.change(() => { a.risk = { monthlyIncome: d.monthlyIncome, monthlyExpenses: d.monthlyExpenses, otherDebt: d.otherDebt, score: d.score, note, at: this.now(), by: actor.id }; this.log("application.risk_checked", "application", a.ref, [a.id, a.clientId], note, null, { score: d.score }); });
  }
  moveApplication(d: { id: string; from: ApplicationStatus; to: ApplicationStatus; reason?: string }): ApplicationStatus {
    const actor = this.need("submitApplication"), a = this.application(d.id), c = this.client(a.clientId), p = this.product(a.productId);
    if (a.status !== d.from) this.stale("This application", a.status);
    const step = `${d.from}>${d.to}`;
    if (step !== "draft>submitted") this.need("decideApplication");
    if (step === "submitted>under_review" || step === "under_review>approved") { if (c.kycStatus !== "verified") fail("KYC_REQUIRED", "Verify the client's identity first."); }
    else if (step === "submitted>declined" || step === "under_review>declined") this.reason(d.reason, "Give a reason for declining.");
    else if (step !== "draft>submitted") fail("INVALID_TRANSITION", `An application cannot go from ${words(d.from)} to ${words(d.to)}.`);
    if (step === "under_review>approved") {
      if (!a.risk) fail("RISK_REQUIRED", "Record the risk check before approving.");
      if (this.setting("distinct_approver") === true && a.createdBy === actor.id) fail("SEPARATION_OF_DUTIES", "Someone else must approve an application you created.");
    }
    return this.change(() => {
      a.status = d.to;
      if (d.to === "approved" || d.to === "declined") Object.assign(a, { decidedBy: actor.id, decidedAt: this.now(), reason: d.reason?.trim() || null });
      if (d.to === "submitted") this.notify("manager", "Application submitted", `${c.displayName} · ${ugx(a.amount)}`, "/approvals", c.branchId);
      if (d.to === "approved") this.notify("accountant", "Ready to pay out", `${c.displayName} · ${ugx(a.amount)}`, "/disbursements", c.branchId);
      if (d.to === "declined") this.notify("officer", "Application declined", `${c.displayName} · ${d.reason?.trim() ?? ""}`, "/applications", c.branchId);
      this.log(`application.${d.to}`, "application", a.ref, [a.id, a.clientId], d.reason ?? null, { status: d.from }, { status: d.to });
      this.say(d.to === "approved" ? "approval" : "review", `Application ${words(d.to)}`, `${c.displayName} · ${p.name}`, c.branchId);
      return d.to;
    });
  }

  // ---------------------------------------------------------------- money
  payOut({ requestKey, ...d }: { applicationId: string; method: Method; reference: string; requestKey: string }): string {
    const actor = this.need("payOut"), a = this.application(d.applicationId), c = this.client(a.clientId);
    if (!this.state.keys[requestKey]) {
      this.reason(d.reference, "Enter the payout reference.");
      const existing = this.state.loans.find((l) => l.applicationId === a.id);
      if (existing) fail("ALREADY_DISBURSED", `This application was already paid out as ${existing.ref}.`);
      if (a.status !== "approved") fail("STALE_STATE", `Only approved applications can be paid out. This one is ${words(a.status)}.`);
      if (this.setting("distinct_disburser") === true && a.decidedBy === actor.id) fail("SEPARATION_OF_DUTIES", "Someone else must pay out an application you approved.");
    }
    return this.once(requestKey, "payOut", d, () => {
      const p = this.product(a.productId), start = this.setting("schedule_start") === "approval" && a.decidedAt ? dayOf(a.decidedAt) : this.today(), q = buildQuote(p, a.amount, start);
      const id = this.id("loan"), ref = `LOAN-${this.next("loan", 9101)}`;
      this.state.loans.push({ id, ref, applicationId: a.id, clientId: a.clientId, productId: p.id, principal: a.amount, interest: q.interest, fee: q.fee, owed: { principal: a.amount, interest: q.interest, penalty: 0 }, credit: 0, status: "active", at: this.now(), by: actor.id, approvedBy: a.decidedBy, method: d.method, reference: d.reference.trim(), grace: p.graceDays, lateFee: p.lateFee, closedAt: null });
      for (const s of q.schedule) this.state.instalments.push({ id: this.id("inst"), loanId: id, seq: s.seq, dueOn: s.dueOn, due: { principal: s.principal, interest: s.interest, penalty: 0 }, paid: zero(), feeApplied: false });
      a.status = "disbursed";
      this.post("disbursement", `Payout ${ref} · ${c.displayName}`, id, c.branchId, ref, [["1100", a.amount, 0], [cashAccount(d.method), 0, a.amount - q.fee], ["4020", 0, q.fee]]);
      this.log("loan.disbursed", "loan", ref, [id, a.id, c.id], d.reference, { application_status: "approved" }, { application_status: "disbursed", principal: a.amount, interest: q.interest, fee: q.fee, method: d.method });
      this.say("disbursement", "Loan disbursed", `${c.displayName} · ${ugx(a.amount)}`, c.branchId);
      this.notify("officer", "Loan paid out", `${c.displayName} · ${ref}`, "/collections", c.branchId);
      return id;
    });
  }
  private settle(l: SLoan, amount: number, method: PaymentMethod): SPayment {
    const c = this.client(l.clientId), list = this.insts(l.id), before = { ...l.owed };
    const { alloc, left } = allocate(list, amount, this.setting<Part[]>("allocation_order"), this.setting<string>("allocation_scope"));
    const split = zero();
    for (const i of list) { const got = alloc[i.id]; if (got) for (const part of ["principal", "interest", "penalty"] as const) { i.paid[part] += got[part]; split[part] += got[part]; l.owed[part] -= got[part]; } }
    l.credit += left;
    if (this.setting("close_rule") === "principal_only" ? l.owed.principal === 0 : total(l.owed) === 0) { l.status = "completed"; l.closedAt = this.now(); }
    const p: SPayment = { id: this.id("pay"), ref: `COL-${this.next("payment", 5401)}`, loanId: l.id, amount, method, status: "posted", split, over: left, at: this.now(), by: this.actor.id, reconciliationId: null, alloc, reversedAt: null, balanceAfter: total(l.owed) };
    this.state.payments.push(p);
    this.log("payment.posted", "collection", p.ref, [p.id, l.id, c.id], null, { ...before, loan_status: "active" }, { ...l.owed, loan_status: l.status, amount, method });
    return p;
  }
  recordPayment({ requestKey, ...d }: { loanId: string; amount: number; method: Method; requestKey: string }): { ref: string; paymentId: string } {
    this.need("recordPayment"); const l = this.loan(d.loanId), c = this.client(l.clientId);
    if (!this.state.keys[requestKey]) {
      if (!Number.isInteger(d.amount) || d.amount <= 0) fail("VALIDATION", "Enter a whole amount in shillings.");
      this.assigned(c);
      if (l.status !== "active") fail("LOAN_CLOSED", `This loan is ${words(l.status)} and cannot take payments.`);
      if (d.amount > total(l.owed) && this.setting("allow_overpayment") !== true) fail("OVERPAYMENT", `Amount is more than the ${ugx(total(l.owed))} still owed.`);
    }
    return this.once(requestKey, "recordPayment", d, () => {
      const p = this.settle(l, d.amount, d.method);
      this.post("payment", `Payment ${p.ref} · ${c.displayName}`, l.id, c.branchId, p.ref, [[cashAccount(d.method), d.amount, 0], ["1100", 0, p.split.principal], ["4000", 0, p.split.interest], ["4010", 0, p.split.penalty], ["2000", 0, p.over]]);
      this.say("collection", "Payment recorded", `${c.displayName} · ${ugx(d.amount)} by ${words(d.method)}`, c.branchId);
      return { ref: p.ref, paymentId: p.id };
    });
  }
  reversePayment({ requestKey, ...d }: { paymentId: string; reason: string; requestKey: string }): { status: "reversed" | "pending" } {
    const actor = this.need("reversePayment"), p = this.state.payments.find((x) => x.id === d.paymentId) ?? fail("NOT_FOUND", "Payment not found."), l = this.loan(p.loanId);
    const why = this.reason(d.reason, "Give a reason for the reversal.");
    if (!this.state.keys[requestKey]) {
      if (p.status !== "posted") fail("ALREADY_REVERSED", "This payment was already reversed.");
      if (p.reconciliationId) fail("RECONCILED", "This payment is part of a count and cannot be reversed.");
      if (this.state.bankLines.some((b) => b.entryRef && this.state.entries.some((e) => e.ref === b.entryRef && e.sourceRef === p.ref))) fail("RECONCILED", "This payment is matched to a statement line. Undo the match first.");
      if (l.status === "written_off") fail("LOAN_CLOSED", "This loan was written off.");
      if (p.over > l.credit - this.held(l.id)) fail("NOT_ELIGIBLE", "The credit from this payment has already been used or refunded.");
    }
    return this.once(requestKey, "reversePayment", d, () => {
      const c = this.client(l.clientId), asked = this.state.reversalRequests.find((r) => r.paymentId === p.id);
      if (this.setting<number>("reversal_approvers") >= 2) {
        if (!asked) {
          this.state.reversalRequests.push({ paymentId: p.id, reason: why, requestedBy: actor.id, requestedAt: this.now() });
          this.log("payment.reversal_requested", "collection", p.ref, [p.id, l.id, c.id], why, { status: "posted" }, { reversal: "waiting for a second approver" });
          this.notify("manager", "Reversal needs a second approver", `${p.ref} · ${ugx(p.amount)}`, "/corrections", c.branchId);
          return { status: "pending" as const };
        }
        if (asked.requestedBy === actor.id) return { status: "pending" as const };
      }
      const before = { ...l.owed }, was = l.status;
      for (const i of this.insts(l.id)) { const got = p.alloc[i.id]; if (got) for (const part of ["principal", "interest", "penalty"] as const) i.paid[part] -= got[part]; }
      for (const part of ["principal", "interest", "penalty"] as const) l.owed[part] += p.split[part];
      l.credit -= p.over; l.status = "active"; l.closedAt = null; p.status = "reversed"; p.reversedAt = this.now();
      this.state.reversals.push({ id: this.id("rev"), paymentId: p.id, reason: why, requestedBy: asked?.requestedBy ?? actor.id, by: actor.id, at: this.now() });
      this.state.reversalRequests = this.state.reversalRequests.filter((r) => r.paymentId !== p.id);
      this.post("payment_reversal", `Reversal of ${p.ref}`, l.id, c.branchId, p.ref, [["1100", p.split.principal, 0], ["4000", p.split.interest, 0], ["4010", p.split.penalty, 0], ["2000", p.over, 0], [p.method === "credit" ? "2000" : cashAccount(p.method), 0, p.amount]]);
      if (p.method === "credit") { const source = this.state.loans.find((x) => x.id === this.state.audit.find((a) => a.action === "credit.applied" && a.ids.includes(p.id))?.ids[0]); if (source) source.credit += p.amount; }
      this.log("payment.reversed", "collection", p.ref, [p.id, l.id, c.id], why, { status: "posted", ...before, loan_status: was }, { status: "reversed", ...l.owed, loan_status: "active", amount: p.amount });
      this.say("collection", "Payment reversed", `${p.ref} · ${ugx(p.amount)}`, c.branchId);
      this.notify("manager", "Payment reversed", `${p.ref} · ${ugx(p.amount)}`, "/corrections", c.branchId);
      return { status: "reversed" as const };
    });
  }
  private chargeLateFees(): number {
    let n = 0;
    for (const l of this.state.loans) {
      if (l.status !== "active" || l.lateFee <= 0 || !this.inScope(this.branchOf(l))) continue;
      for (const i of this.insts(l.id)) {
        const unpaid = i.due.principal - i.paid.principal + i.due.interest - i.paid.interest;
        if (i.feeApplied || unpaid <= 0 || addDays(i.dueOn, l.grace) >= this.today()) continue;
        const fee = Math.round(unpaid * (l.lateFee / 100));
        i.due.penalty += fee; i.feeApplied = true; l.owed.penalty += fee; n += 1;
        this.log("loan.late_fee", "loan", l.ref, [l.id, l.clientId], `Instalment ${i.seq} overdue`, null, { fee, installment: i.seq, unpaid });
      }
    }
    return n;
  }
  applyLateFees(): number { this.need("applyLateFees"); return this.change(() => this.chargeLateFees()); }
  writeOff({ requestKey, ...d }: { loanId: string; reason: string; requestKey: string }): string {
    const actor = this.need("writeOff"), l = this.loan(d.loanId), c = this.client(l.clientId), why = this.reason(d.reason, "Give a reason for the write-off.");
    if (!this.state.keys[requestKey]) {
      if (l.status !== "active") fail("STALE_STATE", `Only open loans can be written off. This one is ${words(l.status)}.`);
      const days = this.due(l).late ? this.due(l).days : 0, least = this.setting<number>("writeoff_min_days_overdue");
      if (days < least) fail("NOT_ELIGIBLE", `A loan must be at least ${least} days overdue to be written off. This one is ${days} days.`);
    }
    return this.once(requestKey, "writeOff", d, () => {
      const id = this.id("woff"), owed = { ...l.owed };
      this.state.writeOffs.push({ id, loanId: l.id, ...owed, days: this.due(l).days, reason: why, at: this.now(), by: actor.id });
      l.status = "written_off"; l.closedAt = this.now(); l.owed = zero();
      this.post("write_off", `Write-off ${l.ref} · ${c.displayName}`, l.id, c.branchId, l.ref, [["5000", owed.principal, 0], ["1100", 0, owed.principal]]);
      this.log("loan.written_off", "loan", l.ref, [l.id, c.id], why, { status: "active", ...owed }, { status: "written_off", ...zero() });
      this.say("review", "Loan written off", `${c.displayName} · ${ugx(owed.principal)}`, c.branchId);
      return id;
    });
  }
  recordRecovery({ requestKey, ...d }: { loanId: string; amount: number; method: Method; requestKey: string }): string {
    const actor = this.need("recordRecovery"), l = this.loan(d.loanId), c = this.client(l.clientId), w = this.state.writeOffs.find((x) => x.loanId === l.id) ?? fail("NOT_ELIGIBLE", "This loan was not written off.");
    if (!this.state.keys[requestKey]) {
      const left = w.principal + w.interest + w.penalty - sum(this.state.recoveries.filter((r) => r.loanId === l.id), (r) => r.amount);
      if (!Number.isInteger(d.amount) || d.amount <= 0) fail("VALIDATION", "Enter a whole amount in shillings.");
      if (d.amount > left) fail("OVERPAYMENT", `Only ${ugx(left)} of this loan is still unrecovered.`);
    }
    return this.once(requestKey, "recordRecovery", d, () => {
      const id = this.id("recov"), ref = `REC-${this.next("recovery", 701)}`;
      this.state.recoveries.push({ id, ref, loanId: l.id, amount: d.amount, method: d.method, at: this.now(), by: actor.id });
      this.post("recovery", `Recovery ${ref} · ${c.displayName}`, l.id, c.branchId, ref, [[cashAccount(d.method), d.amount, 0], ["4030", 0, d.amount]]);
      this.log("loan.recovered", "loan", l.ref, [l.id, c.id], null, null, { amount: d.amount, method: d.method });
      this.say("collection", "Written-off money recovered", `${c.displayName} · ${ugx(d.amount)}`, c.branchId);
      return id;
    });
  }
  requestRefund({ requestKey, ...d }: { loanId: string; amount: number; reason: string; requestKey: string }): string {
    const actor = this.need("requestRefund"), l = this.loan(d.loanId), c = this.client(l.clientId), why = this.reason(d.reason, "Give a reason for the refund.");
    if (!this.state.keys[requestKey]) { const free = l.credit - this.held(l.id); if (!Number.isInteger(d.amount) || d.amount <= 0 || d.amount > free) fail("VALIDATION", `Enter an amount up to the ${ugx(free)} of free credit.`); }
    return this.once(requestKey, "requestRefund", d, () => {
      const id = this.id("refund"), ref = `RFD-${this.next("refund", 301)}`;
      this.state.refunds.push({ id, ref, loanId: l.id, amount: d.amount, reason: why, status: "requested", requestedBy: actor.id, at: this.now(), decidedBy: null, reference: null });
      this.log("refund.requested", "refund", ref, [id, l.id, c.id], why, null, { amount: d.amount });
      this.notify("accountant", "Refund to decide", `${c.displayName} · ${ugx(d.amount)}`, "/corrections", c.branchId);
      return id;
    });
  }
  decideRefund({ requestKey, ...d }: { id: string; approve: boolean; method: Method; reference: string; note: string; requestKey: string }): string {
    const actor = this.need("decideRefund"), r = this.state.refunds.find((x) => x.id === d.id) ?? fail("NOT_FOUND", "Refund not found."), l = this.loan(r.loanId), c = this.client(l.clientId);
    if (!this.state.keys[requestKey]) {
      if (r.status !== "requested") this.stale("This refund", r.status);
      if (this.setting("distinct_refund_decider") === true && r.requestedBy === actor.id) fail("SEPARATION_OF_DUTIES", "Someone else must decide a refund you asked for.");
      this.reason(d.approve ? d.reference : d.note, d.approve ? "Enter the refund reference." : "Give a reason for rejecting.");
    }
    return this.once(requestKey, "decideRefund", d, () => {
      Object.assign(r, { status: d.approve ? "paid" : "rejected", decidedBy: actor.id, reference: d.approve ? d.reference.trim() : null });
      if (d.approve) { l.credit -= r.amount; this.post("refund", `Refund ${r.ref} · ${c.displayName}`, l.id, c.branchId, r.ref, [["2000", r.amount, 0], [cashAccount(d.method), 0, r.amount]]); }
      this.log(`refund.${r.status}`, "refund", r.ref, [r.id, l.id, c.id], d.approve ? d.reference : d.note, { status: "requested" }, { status: r.status, amount: r.amount });
      this.say("collection", `Refund ${r.status}`, `${c.displayName} · ${ugx(r.amount)}`, c.branchId);
      return r.status;
    });
  }
  applyCredit({ requestKey, ...d }: { fromLoanId: string; toLoanId: string; amount: number; requestKey: string }): string {
    this.need("decideRefund"); const from = this.loan(d.fromLoanId), to = this.loan(d.toLoanId), c = this.client(from.clientId);
    if (!this.state.keys[requestKey]) {
      if (from.clientId !== to.clientId || from.id === to.id) fail("VALIDATION", "Choose another loan of the same client.");
      if (to.status !== "active") fail("LOAN_CLOSED", `This loan is ${words(to.status)} and cannot take payments.`);
      if (!Number.isInteger(d.amount) || d.amount <= 0 || d.amount > Math.min(from.credit - this.held(from.id), total(to.owed))) fail("VALIDATION", "Enter an amount no larger than the free credit and what the loan owes.");
    }
    return this.once(requestKey, "applyCredit", d, () => {
      from.credit -= d.amount;
      const p = this.settle(to, d.amount, "credit");
      this.post("credit_applied", `Credit used ${p.ref} · ${c.displayName}`, to.id, c.branchId, p.ref, [["2000", d.amount, 0], ["1100", 0, p.split.principal], ["4000", 0, p.split.interest], ["4010", 0, p.split.penalty]]);
      this.log("credit.applied", "collection", p.ref, [from.id, p.id, to.id, c.id], null, null, { amount: d.amount, from: from.ref, to: to.ref });
      return p.ref;
    });
  }

  // ---------------------------------------------------------------- counting, bank and transfers
  submitReconciliation({ requestKey, ...d }: { date: string; method: Method; counted: number; note: string; requestKey: string }): string {
    const actor = this.need("submitReconciliation");
    const list = this.myPayments().filter((p) => p.status === "posted" && !p.reconciliationId && p.method === d.method && dayOf(p.at) === d.date), expected = sum(list, (p) => p.amount);
    if (!this.state.keys[requestKey]) {
      if (!Number.isInteger(d.counted) || d.counted < 0) fail("VALIDATION", "Enter the amount counted.");
      if (!d.date || d.date > this.today()) fail("VALIDATION", "Choose today or an earlier day.");
      if (!list.length) fail("NOTHING_TO_RECONCILE", `No ${words(d.method)} payments are waiting to be counted for that day.`);
      if (d.counted !== expected) this.reason(d.note, `Explain the difference of ${ugx(d.counted - expected)}.`);
    }
    return this.once(requestKey, "submitReconciliation", d, () => {
      const id = this.id("recon"), ref = `REC-C${this.next("recon", 101)}`, status = d.counted === expected ? "matched" as const : "variance" as const, branchId = this.scope();
      this.state.reconciliations.push({ id, ref, businessDate: d.date, method: d.method, expected, counted: d.counted, variance: d.counted - expected, paymentCount: list.length, status, note: d.note.trim() || null, submittedBy: actor.id, submittedAt: this.now(), decisionNote: null, branchId });
      for (const p of list) p.reconciliationId = id;
      this.log("reconciliation.submitted", "reconciliation", ref, [id], d.note, null, { status, expected, counted: d.counted, payments: list.length });
      this.say("review", `Count ${status === "matched" ? "matched" : "has a difference"}`, `${ref} · ${ugx(d.counted)}`, branchId);
      this.notify("accountant", status === "variance" ? "Count has a difference" : "Count to approve", `${ref} · ${ugx(d.counted - expected)} difference`, "/reconciliation", branchId);
      return id;
    });
  }
  decideReconciliation(d: { id: string; approve: boolean; note: string }): string {
    const actor = this.need("decideReconciliation"), r = this.state.reconciliations.find((x) => x.id === d.id && this.inScope(x.branchId)) ?? fail("NOT_FOUND", "Count not found.");
    if (r.status !== "matched" && r.status !== "variance") this.stale("This count", r.status);
    if (this.setting("distinct_reconciliation_decider") === true && r.submittedBy === actor.id) fail("SEPARATION_OF_DUTIES", "Someone else must decide a count you submitted.");
    if (!d.approve || r.status === "variance") this.reason(d.note, "Add a note for this decision.");
    return this.change(() => {
      const before = r.status; r.status = d.approve ? "approved" : "rejected"; r.decisionNote = d.note.trim() || null;
      if (!d.approve) for (const p of this.state.payments) if (p.reconciliationId === r.id) p.reconciliationId = null;
      this.log(`reconciliation.${r.status}`, "reconciliation", r.ref, [r.id], d.note, { status: before }, { status: r.status });
      this.say("review", `Count ${r.status}`, r.ref, r.branchId);
      return r.status;
    });
  }
  recordTransfer({ requestKey, ...d }: { from: MoneyAccount; to: MoneyAccount; amount: number; reference: string; requestKey: string }): string {
    this.need("manageBank");
    if (!this.state.keys[requestKey]) {
      this.reason(d.reference, "Enter the deposit or transfer reference.");
      if (d.from === d.to) fail("VALIDATION", "Choose two different accounts.");
      const have = this.balances(this.state.entries).get(d.from) ?? { debit: 0, credit: 0 };
      if (!Number.isInteger(d.amount) || d.amount <= 0 || d.amount > have.debit - have.credit) fail("VALIDATION", `Enter an amount up to the ${ugx(have.debit - have.credit)} in that account.`);
    }
    return this.once(requestKey, "recordTransfer", d, () => {
      const name = (code: string) => accounts.find((a) => a.code === code)?.name ?? code;
      const e = this.post("transfer", `${name(d.from)} to ${name(d.to)} · ${d.reference.trim()}`, null, null, d.reference.trim(), [[d.to, d.amount, 0], [d.from, 0, d.amount]]);
      this.log("bank.transfer", "bank", e?.ref ?? null, [], d.reference, null, { amount: d.amount, from: name(d.from), to: name(d.to) });
      return e?.ref ?? "";
    });
  }
  importBankLines(d: { account: "1010" | "1020"; lines: { date: string; text: string; amount: number }[] }): { added: number; skipped: number } {
    this.need("manageBank");
    if (!d.lines.length) fail("VALIDATION", "There are no lines to add.");
    for (const l of d.lines) if (!/^\d{4}-\d{2}-\d{2}$/.test(l.date) || Number.isNaN(Date.parse(l.date)) || !Number.isInteger(l.amount) || l.amount === 0 || !l.text.trim()) fail("VALIDATION", "Each line needs a date (YYYY-MM-DD), a description and a whole amount.");
    return this.change(() => {
      const have = new Map<string, number>();
      const print = (l: { date: string; text: string; amount: number }) => `${l.date}|${l.text.trim().toLowerCase()}|${l.amount}`;
      for (const l of this.state.bankLines) if (l.account === d.account) have.set(print(l), (have.get(print(l)) ?? 0) + 1);
      let added = 0;
      for (const l of d.lines) {
        const left = have.get(print(l)) ?? 0;
        if (left > 0) { have.set(print(l), left - 1); continue; }
        this.state.bankLines.push({ id: this.id("line"), account: d.account, date: l.date, text: l.text.trim(), amount: l.amount, status: "unmatched", entryRef: null, note: null }); added += 1;
      }
      this.log("bank.imported", "bank", null, [], null, null, { added, skipped: d.lines.length - added });
      return { added, skipped: d.lines.length - added };
    });
  }
  private line(id: string) { this.need("manageBank"); return this.state.bankLines.find((l) => l.id === id) ?? fail("NOT_FOUND", "Statement line not found."); }
  matchBankLine(d: { id: string; entryRef: string }): void {
    const l = this.line(d.id); if (l.status !== "unmatched") this.stale("This line", l.status);
    if (this.state.bankLines.some((x) => x.account === l.account && x.entryRef === d.entryRef)) fail("DUPLICATE", "That ledger entry is already matched to another line.");
    const e = this.state.entries.find((x) => x.ref === d.entryRef) ?? fail("NOT_FOUND", "Ledger entry not found."), amount = sum(e.lines.filter((x) => x.account === l.account), (x) => x.debit - x.credit);
    if (amount !== l.amount) fail("VALIDATION", `The amounts differ: the statement says ${ugx(l.amount)} and the ledger ${ugx(amount)}.`);
    this.change(() => { l.status = "matched"; l.entryRef = e.ref; this.log("bank.matched", "bank", e.ref, [], l.text, null, { amount }); });
  }
  explainBankLine(d: { id: string; note: string }): void { const l = this.line(d.id); if (l.status !== "unmatched") this.stale("This line", l.status); const note = this.reason(d.note, "Explain what this line is."); this.change(() => { l.status = "explained"; l.note = note; this.log("bank.explained", "bank", null, [], note, null, { amount: l.amount }); }); }
  unmatchBankLine(id: string): void { const l = this.line(id); if (l.status === "unmatched") this.stale("This line", l.status); this.change(() => { this.log("bank.unmatched", "bank", l.entryRef, [], l.text, { status: l.status }, { status: "unmatched" }); l.status = "unmatched"; l.entryRef = null; l.note = null; }); }

  // ---------------------------------------------------------------- people, messages and administration
  sendMessage({ requestKey, ...d }: { clientIds: string[]; channel: "sms" | "whatsapp"; body: string; requestKey: string }): { sent: number; failed: number } {
    const actor = this.need("sendMessage"), body = d.body.trim();
    if (!d.clientIds.length) fail("VALIDATION", "Choose at least one client.");
    if (body.length < 5 || body.length > 320) fail("VALIDATION", "Write a message of 5 to 320 characters.");
    const people = d.clientIds.map((id) => this.client(id));
    return this.once(requestKey, "sendMessage", d, () => {
      let failed = 0;
      for (const c of people) {
        const loans = this.state.loans.filter((l) => l.clientId === c.id && l.status === "active").map((l) => this.loanView(l)), next = loans[0];
        const text = body.replaceAll("{name}", c.displayName.split(" ")[0] ?? c.displayName).replaceAll("{amount}", next ? ugx(next.nextDueAmount ?? 0) : "your balance").replaceAll("{date}", next?.nextDueOn ?? "the due date");
        const error = c.phone ? null : "No phone number on file"; if (error) failed += 1;
        this.state.messages.push({ id: this.id("msg"), clientId: c.id, clientName: c.displayName, channel: d.channel, body: text, status: error ? "failed" : "sent", at: this.now(), by: actor.id, error });
        this.log("message.sent", "client", c.externalRef, [c.id], null, null, { channel: d.channel, status: error ? "failed" : "sent" });
      }
      return { sent: people.length - failed, failed };
    });
  }
  runJob(id: string): { result: string } {
    this.need("applyLateFees"); const job = this.state.jobs.find((j) => j.id === id) ?? fail("NOT_FOUND", "Task not found.");
    return this.change(() => {
      let result: string;
      if (id === "late-fees") { const n = this.chargeLateFees(); result = `${n} late ${n === 1 ? "fee" : "fees"} charged`; }
      else if (id === "ledger-check") { const f = this.finance(); result = f.portfolio_difference === 0 && f.trial_balance_difference === 0 ? "Ledger agrees with loans" : "Difference found"; }
      else { const n = this.summary().overdue_count; result = `${n} overdue ${n === 1 ? "loan" : "loans"} listed for collectors`; if (n) this.notify("collector", "Overdue loans to visit", result, "/collections", this.scope()); }
      job.lastRunAt = this.now(); job.lastResult = result; this.log("job.ran", "job", job.name, [], result, null, null);
      return { result };
    });
  }
  markNotificationsRead(): void { const a = this.staffOnly(); this.change(() => { for (const n of this.state.notes) if ((a.roles.includes(n.role) || a.roles.includes("admin")) && !n.readBy.includes(a.id)) n.readBy.push(a.id); }); }
  saveProduct(p: Omit<Product, "id" | "termsConfirmed"> & { id: string | null }): string {
    this.need("administer"); const code = p.code.trim().toUpperCase();
    if (p.name.trim().length < 2 || code.length < 2) fail("VALIDATION", "Name and code are required.");
    if (this.state.products.some((x) => x.code === code && x.id !== p.id)) fail("DUPLICATE", `A product with code ${code} already exists.`);
    const whole = [p.installments, p.cycleDays, p.graceDays, p.minAmount, p.maxAmount].every(Number.isInteger);
    if (!whole || p.monthlyRate < 0 || p.installments < 1 || p.installments > 60 || p.cycleDays < 1 || p.graceDays < 0 || p.graceDays > 365 || p.minAmount < 1 || p.maxAmount < p.minAmount || p.processingFee < 0 || p.processingFee >= 100 || p.lateFee < 0) fail("VALIDATION", "Check the product terms.");
    return this.change(() => {
      const old = this.state.products.find((x) => x.id === p.id), id = old?.id ?? this.id("prod"), next: Product = { ...p, id, name: p.name.trim(), code, termsConfirmed: old?.termsConfirmed ?? false };
      if (old) this.log("product.updated", "product", code, [id], null, { ...old }, { ...next }); else this.log("product.created", "product", code, [id], null, null, { ...next });
      if (old) Object.assign(old, next); else this.state.products.push(next);
      return id;
    });
  }
  confirmProduct(d: { id: string; confirmed: boolean }): void { this.need("administer"); const p = this.product(d.id); this.change(() => { this.log("product.confirmed", "product", p.code, [p.id], null, { terms_confirmed: p.termsConfirmed }, { terms_confirmed: d.confirmed }); p.termsConfirmed = d.confirmed; }); }
  saveSetting(d: { key: string; value: unknown }): void {
    this.need("administer"); const s = this.state.settings.find((x) => x.key === d.key) ?? fail("NOT_FOUND", "Unknown rule."), v = d.value;
    const ok = d.key === "allocation_order" ? allocationOrders.some((o) => JSON.stringify(o) === JSON.stringify(v)) : d.key === "allocation_scope" ? v === "loan" || v === "installment" : d.key === "schedule_start" ? v === "payout" || v === "approval"
      : d.key === "reversal_approvers" ? v === 1 || v === 2 : d.key === "close_rule" ? v === "all_components" || v === "principal_only" : d.key === "writeoff_min_days_overdue" ? Number.isInteger(v) && Number(v) >= 0 : typeof v === "boolean";
    if (!ok) fail("VALIDATION", "That value is not allowed for this rule.");
    this.change(() => { this.log("setting.changed", "setting", d.key, [], null, { value: s.value }, { value: v }); s.value = v; });
  }
  private member(id: string) { this.need("administer"); if (id === this.actor.id) fail("FORBIDDEN", "You cannot change your own access."); return this.state.staff.find((s) => s.id === id) ?? fail("NOT_FOUND", "Team member not found."); }
  setStaffRoles(d: { userId: string; roles: string[] }): void { const s = this.member(d.userId); this.change(() => { const roles = d.roles.length ? [...new Set([...d.roles, "staff"])] : []; this.log("staff.roles_changed", "staff", s.name, [s.id], null, { roles: s.roles }, { roles }); s.roles = roles; }); }
  grantStaff(userId: string): void { const s = this.member(userId); this.change(() => { if (!s.roles.includes("staff")) s.roles.push("staff"); this.log("staff.approved", "staff", s.name, [s.id], null, null, { roles: s.roles }); }); }
  addStaff(d: { name: string; email: string; roles: string[]; branchId: string | null }): void {
    this.need("administer"); const email = d.email.trim().toLowerCase();
    if (d.name.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(email)) fail("VALIDATION", "Enter a name and a valid email address.");
    if (!d.roles.length) fail("VALIDATION", "Choose at least one role.");
    if (this.state.staff.some((s) => s.email === email)) fail("DUPLICATE", "Someone with this email address is already on the team.");
    this.change(() => { const id = this.id("staff"); this.state.staff.push({ id, name: d.name.trim(), email, roles: [...d.roles, "staff"], branchId: d.branchId, active: true }); this.log("staff.added", "staff", d.name.trim(), [id], null, null, { roles: d.roles, branch: this.branchName(d.branchId) }); });
  }
  updateStaff(d: { id: string; branchId: string | null; active: boolean }): void { const s = this.member(d.id); this.change(() => { this.log("staff.updated", "staff", s.name, [s.id], null, { active: s.active, branch: this.branchName(s.branchId) }, { active: d.active, branch: this.branchName(d.branchId) }); s.branchId = d.branchId; s.active = d.active; }); }
  assignClients(d: { clientIds: string[]; officerId: string | null; collectorId: string | null }): void {
    this.need("assignStaff"); const list = d.clientIds.map((id) => this.client(id)); if (!list.length) fail("VALIDATION", "Choose at least one client.");
    for (const [id, role] of [[d.officerId, "officer"], [d.collectorId, "collector"]] as const) { if (!id) continue; const s = this.state.staff.find((x) => x.id === id); if (!s?.active || !s.roles.includes(role)) fail("VALIDATION", `Choose an active ${role}.`); if (s?.branchId && list.some((c) => c.branchId !== s.branchId)) fail("VALIDATION", `${s.name} works in another branch.`); }
    this.change(() => { for (const c of list) { this.log("client.assigned", "client", c.externalRef, [c.id], null, { officer: this.staffName(c.officerId), collector: this.staffName(c.collectorId) }, { officer: d.officerId ? this.staffName(d.officerId) : "None", collector: d.collectorId ? this.staffName(d.collectorId) : "None" }); c.officerId = d.officerId; c.collectorId = d.collectorId; } });
  }
  setBranch(branchId: string | null): void { this.need("allBranches"); if (branchId && !this.state.branches.some((b) => b.id === branchId)) fail("NOT_FOUND", "Branch not found."); this.state.branchScope = branchId; }
  saveBranch(d: { id: string | null; name: string; code: string; location: string; active: boolean }): void {
    this.need("administer"); const code = d.code.trim().toUpperCase();
    if (d.name.trim().length < 2 || code.length < 2 || d.location.trim().length < 2) fail("VALIDATION", "Name, code and location are required.");
    if (this.state.branches.some((b) => b.code === code && b.id !== d.id)) fail("DUPLICATE", `A branch with code ${code} already exists.`);
    if (!d.active && d.id && this.state.loans.some((l) => l.status === "active" && this.branchOf(l) === d.id)) fail("NOT_ELIGIBLE", "A branch with open loans cannot be closed.");
    this.change(() => { const old = this.state.branches.find((b) => b.id === d.id), next = { id: old?.id ?? this.id("branch"), name: d.name.trim(), code, location: d.location.trim(), active: d.active }; this.log(old ? "branch.updated" : "branch.created", "branch", code, [next.id], null, old ? { ...old } : null, next); if (old) Object.assign(old, next); else this.state.branches.push(next); });
  }
}
