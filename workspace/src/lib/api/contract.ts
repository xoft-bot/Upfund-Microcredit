// The shared data contract. Every screen depends on this file and on nothing behind it.
// An adapter (cloud.ts, trial/adapter.ts, later one for original Upfund's API) implements WorkspaceApi in full.

// ---------------------------------------------------------------- Errors
export type ApiErrorCode =
  | "NETWORK" | "TIMEOUT" | "RATE_LIMITED" | "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" | "VALIDATION" | "DUPLICATE" | "STALE_STATE" | "INVALID_TRANSITION"
  | "KYC_REQUIRED" | "RISK_REQUIRED" | "SEPARATION_OF_DUTIES" | "NOT_ASSIGNED" | "ALREADY_DISBURSED" | "IDEMPOTENCY_CONFLICT" | "LOAN_CLOSED" | "OVERPAYMENT"
  | "ALREADY_REVERSED" | "RECONCILED" | "NOT_ELIGIBLE" | "NOTHING_TO_RECONCILE" | "NOT_AVAILABLE" | "UNKNOWN";
/** One error shape for every adapter: a code the screens can act on and a sentence staff can read. */
export class ApiError extends Error {
  readonly code: ApiErrorCode;
  constructor(code: ApiErrorCode, message: string) { super(message); this.name = "ApiError"; this.code = code; }
}
const knownCodes = new Set<string>(["NETWORK", "TIMEOUT", "RATE_LIMITED", "UNAUTHENTICATED", "FORBIDDEN", "NOT_FOUND", "VALIDATION", "DUPLICATE", "STALE_STATE",
  "INVALID_TRANSITION", "KYC_REQUIRED", "RISK_REQUIRED", "SEPARATION_OF_DUTIES", "NOT_ASSIGNED", "ALREADY_DISBURSED", "IDEMPOTENCY_CONFLICT", "LOAN_CLOSED",
  "OVERPAYMENT", "ALREADY_REVERSED", "RECONCILED", "NOT_ELIGIBLE", "NOTHING_TO_RECONCILE", "NOT_AVAILABLE"]);
/** Turns anything an adapter throws ("CODE: sentence", a network failure, an expired session) into an ApiError. */
export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  const message = error instanceof Error ? error.message : String(error);
  const match = /^([A-Z_]+):\s*(.+)$/s.exec(message);
  if (match?.[1] && match[2] && knownCodes.has(match[1])) return new ApiError(match[1] as ApiErrorCode, match[2]);
  if (/jwt expired|not signed in|session.*(missing|expired)/i.test(message)) return new ApiError("UNAUTHENTICATED", "Your session has ended. Sign in again to continue.");
  if (/failed to fetch|networkerror|load failed/i.test(message)) return new ApiError("NETWORK", "The connection was lost. Check it and try again.");
  return new ApiError("UNKNOWN", message);
}

// ---------------------------------------------------------------- What an adapter can do
/** Parts of the workspace an adapter may not serve yet. A screen shows a plain "not available" state when one is missing. */
export type Capability =
  | "clientRecord" | "documents" | "security" | "risk" | "quote" | "branches" | "assignments" | "staffAdmin" | "corrections" | "recovery" | "credit"
  | "bank" | "accounting" | "messages" | "jobs" | "offline";
export type AdapterKind = "cloud" | "trial" | "upfund";

export type Method = "cash" | "mobile_money";
/** "credit" is client credit applied to a loan: no money is received. */
export type PaymentMethod = Method | "credit";
export type ApplicationStatus = "draft" | "submitted" | "under_review" | "approved" | "declined" | "disbursed";
export type LoanState = "active" | "overdue" | "completed" | "written_off";

export interface Product {
  id: string; name: string; code: string; monthlyRate: number; installments: number; cycleDays: number; graceDays: number;
  minAmount: number; maxAmount: number; processingFee: number; lateFee: number; active: boolean; termsConfirmed: boolean;
}
export interface Client {
  id: string; displayName: string; externalRef: string; location: string; phone: string | null; nationalId: string | null; createdAt: string;
  kycStatus: "pending" | "submitted" | "verified" | "rejected" | "unknown"; kycDocumentType: string | null; kycDocumentRef: string | null;
  kycSubmittedBy: string | null; kycNote: string | null;
  branchId: string | null; branchName: string | null; officerId: string | null; collectorId: string | null;
}
export interface Application {
  id: string; ref: string; clientId: string; clientName: string; clientKyc: string; productName: string; requestedAmount: number;
  status: ApplicationStatus; createdAt: string; createdBy: string | null; decidedBy: string | null; decisionReason: string | null;
  purpose: string | null; riskScore: number | null;
  /** Original workflow stage is retained when several stages share one display group. */
  upfundStage?: string;
}
export interface Loan {
  id: string; ref: string; clientId: string; clientName: string; productName: string; principalAmount: number; outstandingPrincipal: number;
  outstandingInterest: number; outstandingPenalty: number; totalOutstanding: number; interestTotal: number; status: LoanState;
  dueDate: string; disbursedAt: string; nextDueOn: string | null; nextDueAmount: number | null; daysOverdue: number;
  branchName: string | null; officerId: string | null; collectorId: string | null; credit: number; writtenOff: number; recovered: number;
}
export interface Payment {
  id: string; ref: string; loanId: string; loanRef: string; clientName: string; amount: number; method: PaymentMethod; status: "posted" | "reversed" | "recorded" | "pending_reconciliation" | "verified";
  principal: number; interest: number; penalty: number; recordedAt: string; recordedBy: string | null; reconciliationId: string | null;
}
export interface Instalment {
  id: string; loanId: string; loanRef: string; clientName: string; seq: number; dueOn: string; amountDue: number; amountPaid: number;
  principalDue: number; interestDue: number; penaltyDue: number; state: "paid" | "closed" | "overdue" | "late" | "upcoming";
}
export interface Reconciliation {
  id: string; ref: string; businessDate: string; method: Method; expected: number; counted: number; variance: number; paymentCount: number;
  status: "matched" | "variance" | "approved" | "rejected"; note: string | null; submittedBy: string | null; submittedAt: string; decisionNote: string | null;
}
export interface NotificationItem { id: string; title: string; body: string; link: string; createdAt: string; read: boolean }
export interface AuditEntry {
  id: number; at: string; actorId: string | null; action: string; entityType: string; entityRef: string | null; reason: string | null;
  before: Record<string, unknown> | null; after: Record<string, unknown> | null;
}
export interface JournalLine { id: number; ref: string; kind: string; memo: string; createdAt: string; accountCode: string; accountName: string; debit: number; credit: number; sourceRef: string | null; loanId: string | null; by: string | null }
export interface Setting { key: string; value: unknown; description: string }
export interface ActivityItem { id: string; type: string; title: string; detail: string; timestamp: string }
export interface Summary {
  as_at: string; balance: number; interest_outstanding: number; penalty_outstanding: number; open_loans: number; total_disbursed: number;
  collected_this_month: number; collected_last_month: number; on_time_percent: number | null; in_review: number; ready_to_pay_out: number;
  due_this_week: number; overdue_count: number; overdue_amount: number; kyc_waiting: number; unreconciled_count: number; unreconciled_amount: number;
  reconciliations_waiting: number; written_off_total: number; par: Record<"30" | "60" | "90", number>;
  ageing: Record<"1-7" | "8-30" | "31-90" | "90+", number>; monthly_flow: { month: string; disbursed: number; collected: number }[];
  product_mix: { name: string; outstanding: number; loans: number }[]; pipeline: Record<ApplicationStatus, number>;
}
export interface FinanceCheck {
  as_at: string; accounts: { code: string; name: string; kind: string; debit: number; credit: number; balance: number }[];
  total_debit: number; total_credit: number; portfolio_ledger: number; portfolio_loans: number; portfolio_difference: number;
  trial_balance_difference: number; unbalanced_entries: number; interest_difference: number;
}
export interface Statement {
  as_at: string;
  schedule: { id: string; seq: number; due_on: string; amount_due: number; amount_paid: number; principal_due: number; interest_due: number; penalty_due: number; state: string }[];
  payments: { id: string; ref: string; amount: number; method: PaymentMethod; status: string; principal: number; interest: number; penalty: number; recorded_at: string; reconciliation_id: string | null; paid_to_date: number }[];
  write_off: { reason: string; principal_written_off: number; created_at: string } | null;
}
export interface ReversalRequest { paymentId: string; reason: string; requestedBy: string; requestedAt: string }
export interface ParPoint { date: string; label: string; open_loans: number; balance: number; par30: number | null; par60: number | null; par90: number | null }
export type ParRange = "weeks" | "days";
export interface ScoreRow {
  id: string; name: string; roles: string[]; book_loans: number; book_amount: number; par30: number | null; on_time_percent: number | null;
  collected: number; payments: number; paid_out: number; paid_out_loans: number;
}
export const allocationOrders = [["principal", "penalty", "interest"], ["penalty", "interest", "principal"], ["interest", "penalty", "principal"]] as const;
export interface AllocationResult {
  principal: number; interest: number; penalty: number; unapplied: number; principal_left: number; interest_left: number; penalty_left: number;
  closes_all_components: boolean; closes_principal_only: boolean;
}
export const exampleLoan = { principal: 1000000, interest: 93333, installments: 2 };
export interface Me { permissions?: string[]; clientId?: string | null; userId: string; email: string; name: string; roles: string[]; branchId: string | null }
export interface TeamMember { id: string; name: string; email: string; roles: string[]; branchId: string | null; active: boolean }

// ---------------------------------------------------------------- Records beyond the first workspace
export interface Branch { id: string; name: string; code: string; location: string; active: boolean; clients: number; balance: number }
export interface ClientDocument {
  id: string; clientId: string; kind: string; number: string; fileName: string | null; expiresOn: string | null; status: "submitted" | "verified" | "rejected";
  uploadedAt: string; uploadedBy: string | null; note: string | null; identity: boolean;
}
export interface Guarantor { id: string; clientId: string; name: string; relationship: string; phone: string; status: "pending" | "confirmed" }
export interface Collateral { id: string; clientId: string; kind: string; description: string; value: number; status: "held" | "released" }
export interface ClientRecord { client: Client; documents: ClientDocument[]; guarantors: Guarantor[]; collateral: Collateral[]; messages: Message[]; activity: AuditEntry[]; owed: number; overdue: number; repaid: number; credit: number; nextDueOn: string | null }
export interface RiskCheck { monthlyIncome: number; monthlyExpenses: number; otherDebt: number; score: number; note: string; at: string; by: string | null; instalmentShare: number | null }
export interface ApplicationRecord { application: Application; risk: RiskCheck | null; timeline: AuditEntry[]; quote: Quote; loanId: string | null }
export interface Quote {
  principal: number; interest: number; fee: number; paidOut: number; totalToRepay: number;
  schedule: { seq: number; dueOn: string; principal: number; interest: number; total: number; balance: number }[];
}
export interface StatementRow { id: string; at: string; ref: string; text: string; charged: number; paid: number; balance: number }
export interface LoanRecord { loan: Loan; rows: StatementRow[]; payout: { method: Method; reference: string; fee: number; by: string | null; approvedBy: string | null }; guarantors: Guarantor[]; collateral: Collateral[]; recoveries: Recovery[] }
export interface Receipt {
  ref: string; status: "posted" | "reversed"; clientName: string; clientRef: string; loanRef: string; branchName: string; amount: number; method: PaymentMethod;
  principal: number; interest: number; penalty: number; credit: number; balanceAfter: number; recordedAt: string; recordedBy: string;
}
export interface Reversal { id: string; paymentId: string; paymentRef: string; loanId: string; clientName: string; amount: number; reason: string; status: "waiting" | "reversed"; requestedBy: string | null; at: string }
export interface WriteOff { id: string; loanId: string; loanRef: string; clientName: string; principal: number; interestWaived: number; penaltyWaived: number; daysOverdue: number; reason: string; at: string; recovered: number }
export interface Recovery { id: string; ref: string; loanId: string; loanRef: string; clientName: string; amount: number; method: Method; at: string; by: string | null }
export interface Credit { loanId: string; loanRef: string; clientId: string; clientName: string; amount: number; held: number }
export interface Refund { id: string; ref: string; loanId: string; loanRef: string; clientName: string; amount: number; reason: string; status: "requested" | "paid" | "rejected"; requestedBy: string | null; at: string; decidedBy: string | null; reference: string | null }
export interface Corrections { reversals: Reversal[]; writeOffs: WriteOff[]; recoveries: Recovery[]; credits: Credit[]; refunds: Refund[] }
export type MoneyAccount = "1000" | "1010" | "1020";
export interface BankLine { id: string; account: "1010" | "1020"; date: string; text: string; amount: number; status: "unmatched" | "matched" | "explained"; entryRef: string | null; note: string | null; suggestion: string | null }
export interface BankAccount { code: MoneyAccount; name: string; ledger: number; statement: number | null; difference: number | null; unmatchedLines: number; unmatchedEntries: number }
export interface BankView { accounts: BankAccount[]; lines: BankLine[]; entries: { ref: string; account: MoneyAccount; date: string; text: string; amount: number }[] }
export interface Financials {
  from: string; to: string; income: { code: string; name: string; amount: number }[]; expenses: { code: string; name: string; amount: number }[]; surplus: number;
  assets: { code: string; name: string; amount: number }[]; liabilities: { code: string; name: string; amount: number }[]; equity: { code: string; name: string; amount: number }[]; difference: number;
}
export interface Message { id: string; clientId: string; clientName: string; channel: "sms" | "whatsapp"; body: string; status: "sent" | "failed"; at: string; by: string | null; error: string | null }
export interface Job { id: string; name: string; schedule: string; lastRunAt: string | null; lastResult: string | null }

// ---------------------------------------------------------------- Lists, a screenful at a time
export interface ListRows { clients: Client; loans: Loan; applications: Application; payments: Payment }
export type ListName = keyof ListRows;
/** What a list screen asks for. `status` also takes the groups a screen shows together, such as "open" loans or "waiting" applications. */
export interface ListQuery {
  limit: number; offset?: number | undefined; q?: string | undefined; id?: string | undefined; status?: string | undefined; product?: string | undefined; method?: string | undefined; from?: string | undefined; to?: string | undefined; clientId?: string | undefined;
  assignedTo?: string | undefined; dueBy?: string | undefined; minDays?: number | undefined; maxDays?: number | undefined; uncounted?: boolean | undefined; sort?: "recent" | "due" | "owed" | undefined;
}
/** `total` and `amount` cover everything that matches, not only the rows returned; `counts` cover the whole list. */
export interface Page<T> { rows: T[]; total: number; amount: number | null; counts: Record<string, number>; unavailableFields?: string[] }

// ---------------------------------------------------------------- The adapter interface
type Done = Promise<unknown>;
export interface WorkspaceApi {
  /** Native original shapes are not forced into incomplete financial DTOs. */
  original?: import("./upfund/native").OriginalApi;
  readonly kind: AdapterKind;
  /** Searches, filters and pages a list where the records are kept. An adapter without it hands over whole lists and the gateway pages them. */
  page?<K extends ListName>(name: K, query: ListQuery, signal?: AbortSignal): Promise<Page<ListRows[K]>>;
  // reads
  me(): Promise<Me>;
  summary(): Promise<Summary>;
  products(): Promise<Product[]>;
  clients(): Promise<Client[]>;
  applications(): Promise<Application[]>;
  loans(): Promise<Loan[]>;
  payments(): Promise<Payment[]>;
  calendar(): Promise<Instalment[]>;
  reconciliations(): Promise<Reconciliation[]>;
  notifications(): Promise<NotificationItem[]>;
  audit(): Promise<AuditEntry[]>;
  journal(): Promise<JournalLine[]>;
  finance(): Promise<FinanceCheck>;
  settings(): Promise<Setting[]>;
  reversalRequests(): Promise<ReversalRequest[]>;
  parTrend(range: ParRange): Promise<ParPoint[]>;
  scorecard(): Promise<ScoreRow[]>;
  allocationExample(scope: string, amount: number, penalty: number): Promise<AllocationResult[]>;
  directory(): Promise<Record<string, string>>;
  statement(loanId: string): Promise<Statement>;
  activity(): Promise<ActivityItem[]>;
  /** A short note on newly overdue loans, written from totals only. Null when none could be written. */
  overdueText(figures: import("@/lib/overdue-summary").OverdueFigures): Promise<string | null>;
  team(): Promise<TeamMember[]>;
  branches(): Promise<Branch[]>;
  clientRecord(clientId: string): Promise<ClientRecord>;
  applicationRecord(applicationId: string): Promise<ApplicationRecord>;
  loanRecord(loanId: string): Promise<LoanRecord>;
  receipt(paymentId: string): Promise<Receipt>;
  quote(d: { productId: string; amount: number; startOn: string }): Promise<Quote>;
  corrections(): Promise<Corrections>;
  bank(): Promise<BankView>;
  financials(d: { from: string; to: string }): Promise<Financials>;
  messages(): Promise<Message[]>;
  jobs(): Promise<Job[]>;
  // actions: money actions carry a requestKey so a repeat is never posted twice
  registerClient(d: { displayName: string; externalRef: string; location: string; phone: string; nationalId: string }): Done;
  submitKyc(d: { clientId: string; documentType: string; documentRef: string; fileName?: string; expiresOn?: string }): Done;
  decideKyc(d: { clientId: string; approve: boolean; note: string }): Done;
  createApplication(d: { clientId: string; productId: string; requestedAmount: number; purpose?: string }): Done;
  moveApplication(d: { id: string; from: ApplicationStatus; to: ApplicationStatus; reason?: string }): Done;
  payOut(d: { applicationId: string; method: Method; reference: string; requestKey: string }): Done;
  recordPayment(d: { loanId: string; amount: number; method: Method; requestKey: string }): Done;
  reversePayment(d: { paymentId: string; reason: string; requestKey: string }): Promise<{ status: "reversed" | "pending" }>;
  writeOff(d: { loanId: string; reason: string; requestKey: string }): Done;
  applyLateFees(): Done;
  submitReconciliation(d: { date: string; method: Method; counted: number; note: string; requestKey: string }): Done;
  decideReconciliation(d: { id: string; approve: boolean; note: string }): Done;
  markNotificationsRead(): Done;
  saveProduct(p: Omit<Product, "id" | "termsConfirmed"> & { id: string | null }): Done;
  confirmProduct(d: { id: string; confirmed: boolean }): Done;
  saveSetting(d: { key: string; value: unknown }): Done;
  setStaffRoles(d: { userId: string; roles: string[] }): Done;
  grantStaff(userId: string): Done;
  setBranch(branchId: string | null): Done;
  saveBranch(d: { id: string | null; name: string; code: string; location: string; active: boolean }): Done;
  addStaff(d: { name: string; email: string; roles: string[]; branchId: string | null }): Done;
  updateStaff(d: { id: string; branchId: string | null; active: boolean }): Done;
  assignClients(d: { clientIds: string[]; officerId: string | null; collectorId: string | null }): Done;
  addDocument(d: { clientId: string; kind: string; number: string; fileName: string | null; expiresOn: string | null }): Done;
  reviewDocument(d: { id: string; approve: boolean; note: string }): Done;
  addGuarantor(d: { clientId: string; name: string; relationship: string; phone: string }): Done;
  setGuarantor(d: { id: string; action: "confirm" | "remove" }): Done;
  addCollateral(d: { clientId: string; kind: string; description: string; value: number }): Done;
  releaseCollateral(id: string): Done;
  saveRisk(d: { applicationId: string; monthlyIncome: number; monthlyExpenses: number; otherDebt: number; score: number; note: string }): Done;
  recordRecovery(d: { loanId: string; amount: number; method: Method; requestKey: string }): Done;
  requestRefund(d: { loanId: string; amount: number; reason: string; requestKey: string }): Done;
  decideRefund(d: { id: string; approve: boolean; method: Method; reference: string; note: string; requestKey: string }): Done;
  applyCredit(d: { fromLoanId: string; toLoanId: string; amount: number; requestKey: string }): Done;
  recordTransfer(d: { from: MoneyAccount; to: MoneyAccount; amount: number; reference: string; requestKey: string }): Done;
  importBankLines(d: { account: "1010" | "1020"; lines: { date: string; text: string; amount: number }[] }): Promise<{ added: number; skipped: number }>;
  matchBankLine(d: { id: string; entryRef: string }): Done;
  explainBankLine(d: { id: string; note: string }): Done;
  unmatchBankLine(id: string): Done;
  sendMessage(d: { clientIds: string[]; channel: "sms" | "whatsapp"; body: string; requestKey: string }): Promise<{ sent: number; failed: number }>;
  runJob(id: string): Promise<{ result: string }>;
}
