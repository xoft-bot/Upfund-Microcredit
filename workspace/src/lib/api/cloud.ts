// The existing Lovable Cloud adapter: the app's own stored records behind real sign-in.
// Every write goes through a checked database function; the database is the authority for permissions and balances.
import { supabase } from "@/integrations/supabase/client";
import { summariseOverdue } from "@/lib/overdue-summary.functions";
import {
  allocationOrders, ApiError, exampleLoan, type AllocationResult, type Client, type FinanceCheck, type Instalment, type LoanState, type ParPoint, type Payment,
  type Reconciliation, type ScoreRow, type Statement, type Summary, type AuditEntry, type WorkspaceApi, type Product, type Application, type ApplicationStatus,
  type Loan, type NotificationItem, type JournalLine, type Setting, type ReversalRequest, type ActivityItem, type Me, type TeamMember, type Method,
} from "./contract";

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}
const n = (v: unknown) => Number(v ?? 0);
async function run<T>(call: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  return check(await call);
}
/** Reads every row, however many the server returns at a time, so a search or total never misses the older ones. */
async function every<T extends { id: unknown }>(batch: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const next = check(await batch(rows.length, rows.length + 999));
    if (!next.length || (rows.length && next[0]?.id === rows[0]?.id)) return rows;
    rows.push(...next);
  }
}
/** Parts of the contract this backend does not have. The screens check capabilities first, so this is a second line of defence. */
const missing = async (): Promise<never> => { throw new ApiError("NOT_AVAILABLE", "This is not connected to the stored records yet."); };

export const cloudApi: WorkspaceApi = {
  kind: "cloud",
  overdueText: async (figures) => (await summariseOverdue({ data: figures })).text,
  summary: async () => check(await supabase.rpc("portfolio_overview")) as unknown as Summary,
  products: async (): Promise<Product[]> =>
    check(await supabase.from("loan_products").select("*").order("name")).map((p) => ({
      id: p.id, name: p.name, code: p.code, monthlyRate: n(p.monthly_rate_percent), installments: p.installments, cycleDays: p.cycle_days,
      graceDays: p.grace_days, minAmount: n(p.min_amount), maxAmount: n(p.max_amount), processingFee: n(p.processing_fee_percent),
      lateFee: n(p.late_fee_percent), active: p.active, termsConfirmed: p.terms_confirmed,
    })),
  clients: async (): Promise<Client[]> =>
    (await every((from, to) => supabase.from("clients").select("*").order("created_at", { ascending: false }).order("id").range(from, to))).map((c) => ({
      id: c.id, displayName: c.display_name, externalRef: c.external_ref, location: c.location, phone: c.phone, nationalId: c.national_id,
      createdAt: c.created_at, kycStatus: c.kyc_status as Client["kycStatus"], kycDocumentType: c.kyc_document_type,
      kycDocumentRef: c.kyc_document_ref, kycSubmittedBy: c.kyc_submitted_by, kycNote: c.kyc_note,
      branchId: null, branchName: null, officerId: null, collectorId: null,
    })),
  applications: async (): Promise<Application[]> =>
    (await every((from, to) => supabase.from("loan_applications").select("*, clients(display_name, kyc_status), loan_products(name)").order("created_at", { ascending: false }).order("id").range(from, to))).map((a) => ({
      id: a.id, ref: a.ref, clientId: a.client_id, clientName: a.clients?.display_name ?? "—", clientKyc: a.clients?.kyc_status ?? "pending",
      productName: a.loan_products?.name ?? "—", requestedAmount: n(a.requested_amount), status: a.status, createdAt: a.created_at,
      createdBy: a.created_by, decidedBy: a.decided_by, decisionReason: a.decision_reason, purpose: null, riskScore: null,
    })),
  loans: async (): Promise<Loan[]> =>
    (await every((from, to) => supabase.from("loans_view").select("*").order("disbursed_at", { ascending: false }).order("id").range(from, to))).map((l) => ({
      id: l.id ?? "", ref: l.ref ?? "", clientId: l.client_id ?? "", clientName: l.client_name ?? "—", productName: l.product_name ?? "—",
      principalAmount: n(l.principal_amount), outstandingPrincipal: n(l.outstanding_principal), outstandingInterest: n(l.outstanding_interest),
      outstandingPenalty: n(l.outstanding_penalty), totalOutstanding: n(l.total_outstanding), interestTotal: n(l.interest_total),
      status: (l.effective_status ?? "active") as LoanState, dueDate: l.due_date ?? "", disbursedAt: l.disbursed_at ?? "",
      nextDueOn: l.next_due_on, nextDueAmount: l.next_due_amount === null ? null : n(l.next_due_amount), daysOverdue: n(l.days_overdue),
      branchName: null, officerId: null, collectorId: null, credit: 0, writtenOff: 0, recovered: 0,
    })),
  payments: async (): Promise<Payment[]> =>
    (await every((from, to) => supabase.from("collections").select("*, loans(ref, clients(display_name))").order("recorded_at", { ascending: false }).order("id").range(from, to))).map((c) => ({
      id: c.id, ref: c.ref, loanId: c.loan_id, loanRef: c.loans?.ref ?? "—", clientName: c.loans?.clients?.display_name ?? "—", amount: n(c.amount),
      method: c.method, status: c.status as Payment["status"], principal: n(c.principal_amount), interest: n(c.interest_amount), penalty: n(c.penalty_amount),
      recordedAt: c.recorded_at, recordedBy: c.recorded_by, reconciliationId: c.reconciliation_id,
    })),
  calendar: async (): Promise<Instalment[]> =>
    check(await supabase.from("installments_view").select("*").in("state", ["overdue", "late", "upcoming"]).order("due_on").order("id").limit(300)).map((i) => ({
      id: i.id ?? "", loanId: i.loan_id ?? "", loanRef: i.loan_ref ?? "", clientName: i.client_name ?? "—", seq: n(i.seq), dueOn: i.due_on ?? "",
      amountDue: n(i.amount_due), amountPaid: n(i.amount_paid), principalDue: n(i.principal_due), interestDue: n(i.interest_due), penaltyDue: n(i.penalty_due),
      state: (i.state ?? "upcoming") as Instalment["state"],
    })),
  reconciliations: async (): Promise<Reconciliation[]> =>
    check(await supabase.from("reconciliations").select("*").order("submitted_at", { ascending: false }).limit(100)).map((r) => ({
      id: r.id, ref: r.ref, businessDate: r.business_date, method: r.method, expected: n(r.expected_amount), counted: n(r.counted_amount),
      variance: n(r.variance), paymentCount: r.payment_count, status: r.status as Reconciliation["status"], note: r.note, submittedBy: r.submitted_by,
      submittedAt: r.submitted_at, decisionNote: r.decision_note,
    })),
  notifications: async (): Promise<NotificationItem[]> => {
    const [items, reads] = await Promise.all([
      supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(60),
      supabase.from("notification_reads").select("notification_id"),
    ]);
    const seen = new Set(check(reads).map((r) => r.notification_id));
    return check(items).map((i) => ({ id: i.id, title: i.title, body: i.body, link: i.link, createdAt: i.created_at, read: seen.has(i.id) }));
  },
  audit: async (): Promise<AuditEntry[]> =>
    check(await supabase.from("audit_log").select("*").order("id", { ascending: false }).limit(200)).map((a) => ({
      id: a.id, at: a.at, actorId: a.actor_id, action: a.action, entityType: a.entity_type, entityRef: a.entity_ref, reason: a.reason,
      before: a.before_state as AuditEntry["before"], after: a.after_state as AuditEntry["after"],
    })),
  journal: async (): Promise<JournalLine[]> =>
    check(await supabase.from("journal_view").select("*").order("created_at", { ascending: false }).order("id").limit(120)).map((j) => ({
      id: n(j.id), ref: j.ref ?? "", kind: j.kind ?? "", memo: j.memo ?? "", createdAt: j.created_at ?? "", accountCode: j.account_code ?? "",
      accountName: j.account_name ?? "", debit: n(j.debit), credit: n(j.credit), sourceRef: null, loanId: null, by: null,
    })),
  finance: async () => check(await supabase.rpc("finance_check")) as unknown as FinanceCheck,
  settings: async (): Promise<Setting[]> => check(await supabase.from("app_settings").select("key, value, description").order("key")),
  reversalRequests: async (): Promise<ReversalRequest[]> =>
    check(await supabase.from("reversal_requests").select("*").order("requested_at")).map((r) => ({
      paymentId: r.collection_id, reason: r.reason, requestedBy: r.requested_by, requestedAt: r.requested_at,
    })),
  scorecard: async () => check(await supabase.rpc("staff_scorecard")) as unknown as ScoreRow[],
  directory: async (): Promise<Record<string, string>> =>
    Object.fromEntries(check(await supabase.rpc("staff_directory")).map((p) => [p.id, p.display_name])),
  activity: async (): Promise<ActivityItem[]> =>
    check(await supabase.from("activity_events").select("*").order("created_at", { ascending: false }).limit(12)).map((a) => ({
      id: a.id, type: a.type, title: a.title, detail: a.detail, timestamp: a.created_at,
    })),
  me: async (): Promise<Me> => {
    const { data } = await supabase.auth.getUser();
    const user = data.user;
    if (!user) throw new Error("Not signed in");
    const [profile, roles] = await Promise.all([
      supabase.from("profiles").select("display_name, email").eq("id", user.id).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", user.id),
    ]);
    return {
      userId: user.id,
      email: profile.data?.email ?? user.email ?? "",
      name: profile.data?.display_name ?? user.email ?? "Team member",
      roles: (roles.data ?? []).map((r) => r.role), branchId: null,
    };
  },
  team: async (): Promise<TeamMember[]> => {
    const [profiles, roles] = await Promise.all([
      supabase.from("profiles").select("*").order("created_at"),
      supabase.from("user_roles").select("user_id, role"),
    ]);
    const r = check(roles);
    return check(profiles).map((p) => ({ id: p.id, name: p.display_name ?? "", email: p.email ?? "", roles: r.filter((x) => x.user_id === p.id).map((x) => x.role), branchId: null, active: true }));
  },
  parTrend: async (range) => check(await supabase.rpc("par_trend", range === "weeks" ? { _points: 12, _step_days: 7 } : { _points: 30, _step_days: 1 })) as unknown as ParPoint[],
  statement: async (loanId) => check(await supabase.rpc("loan_statement", { _loan: loanId })) as unknown as Statement,
  allocationExample: async (scope, amount, penalty): Promise<AllocationResult[]> => Promise.all(allocationOrders.map(async (order) =>
    check(await supabase.rpc("allocation_example", {
      _order: order as unknown as never, _scope: scope, _amount: amount, _principal: exampleLoan.principal, _interest: exampleLoan.interest,
      _penalty: penalty, _installments: exampleLoan.installments,
    })) as unknown as AllocationResult)),

  registerClient: (d: { displayName: string; externalRef: string; location: string; phone: string; nationalId: string }) =>
    run(supabase.rpc("register_client", { _name: d.displayName, _ref: d.externalRef, _location: d.location, _phone: d.phone, _national_id: d.nationalId })),
  submitKyc: (d: { clientId: string; documentType: string; documentRef: string }) =>
    run(supabase.rpc("submit_kyc", { _client: d.clientId, _document_type: d.documentType, _document_ref: d.documentRef })),
  decideKyc: (d: { clientId: string; approve: boolean; note: string }) =>
    run(supabase.rpc("decide_kyc", { _client: d.clientId, _approve: d.approve, _note: d.note })),
  createApplication: (d: { clientId: string; productId: string; requestedAmount: number }) =>
    run(supabase.rpc("create_application", { _client: d.clientId, _product: d.productId, _amount: d.requestedAmount })),
  moveApplication: (d: { id: string; from: ApplicationStatus; to: ApplicationStatus; reason?: string }) =>
    run(supabase.rpc("transition_application", { _id: d.id, _expected: d.from, _to: d.to, _reason: d.reason ?? "" })),
  payOut: (d: { applicationId: string; method: Method; reference: string; requestKey: string }) =>
    run(supabase.rpc("disburse_loan", { _application: d.applicationId, _method: d.method, _reference: d.reference, _idempotency_key: d.requestKey })),
  recordPayment: (d: { loanId: string; amount: number; method: Method; requestKey: string }) =>
    run(supabase.rpc("record_payment", { _loan: d.loanId, _amount: d.amount, _method: d.method, _idempotency_key: d.requestKey })),
  reversePayment: async (d: { paymentId: string; reason: string; requestKey: string }) =>
    (await run(supabase.rpc("reverse_payment", { _collection: d.paymentId, _reason: d.reason, _idempotency_key: d.requestKey }))) as unknown as { status: "reversed" | "pending" },
  writeOff: (d: { loanId: string; reason: string; requestKey: string }) =>
    run(supabase.rpc("write_off_loan", { _loan: d.loanId, _reason: d.reason, _idempotency_key: d.requestKey })),
  applyLateFees: () => run(supabase.rpc("apply_late_fees")),
  submitReconciliation: (d: { date: string; method: Method; counted: number; note: string; requestKey: string }) =>
    run(supabase.rpc("submit_reconciliation", { _date: d.date, _method: d.method, _counted: d.counted, _note: d.note, _idempotency_key: d.requestKey })),
  decideReconciliation: (d: { id: string; approve: boolean; note: string }) =>
    run(supabase.rpc("decide_reconciliation", { _id: d.id, _approve: d.approve, _note: d.note })),
  markNotificationsRead: () => run(supabase.rpc("mark_notifications_read")),
  saveProduct: (p: Omit<Product, "id" | "termsConfirmed"> & { id: string | null }) =>
    run(supabase.rpc("save_product", {
      _id: p.id as string, _name: p.name, _code: p.code, _monthly_rate: p.monthlyRate, _installments: p.installments, _cycle_days: p.cycleDays,
      _grace_days: p.graceDays, _min_amount: p.minAmount, _max_amount: p.maxAmount, _processing_fee: p.processingFee, _late_fee: p.lateFee, _active: p.active,
    })),
  confirmProduct: (d: { id: string; confirmed: boolean }) => run(supabase.rpc("confirm_product", { _id: d.id, _confirmed: d.confirmed })),
  saveSetting: (d: { key: string; value: unknown }) => run(supabase.rpc("save_setting", { _key: d.key, _value: d.value as never })),
  setStaffRoles: (d: { userId: string; roles: string[] }) => run(supabase.rpc("set_staff_roles", { _user: d.userId, _roles: d.roles as never })),
  grantStaff: (userId: string) => run(supabase.rpc("grant_staff", { _user: userId })),

  branches: missing,
  clientRecord: missing,
  applicationRecord: missing,
  loanRecord: missing,
  receipt: missing,
  quote: missing,
  corrections: missing,
  bank: missing,
  financials: missing,
  messages: missing,
  jobs: missing,
  setBranch: missing,
  saveBranch: missing,
  addStaff: missing,
  updateStaff: missing,
  assignClients: missing,
  addDocument: missing,
  reviewDocument: missing,
  addGuarantor: missing,
  setGuarantor: missing,
  addCollateral: missing,
  releaseCollateral: missing,
  saveRisk: missing,
  recordRecovery: missing,
  requestRefund: missing,
  decideRefund: missing,
  applyCredit: missing,
  recordTransfer: missing,
  importBankLines: missing,
  matchBankLine: missing,
  explainBankLine: missing,
  unmatchBankLine: missing,
  sendMessage: missing,
  runJob: missing,
};
