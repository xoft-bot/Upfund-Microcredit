import type { AccountantReportingSnapshot, CollectorReportingSnapshot, ManagerReportingSnapshot } from '../../../shared/reporting.js';

export interface ApiEnvelope<T> { ok: boolean; data?: T; error?: { code?: string; message?: string }; correlationId?: string; version?: string; }
export interface PaymentCommand {
  loanId: string;
  branchId: string;
  amount: number;
  idempotencyKey: string;
  receiptReference?: string;
  localId?: string;
  clientId?: string;
  deviceId?: string;
  paymentMethod?: 'cash' | 'mobile_money';
  capturedAt?: string;
}
export interface PaymentResult {
  paymentId: string;
  receiptReference: string;
  principalAmount: number;
  penaltyAmount: number;
  interestAmount: number;
  chargeAmount: number;
  overpaymentAmount: number;
  outstandingPrincipal: number;
  loanStatus: string;
  ledgerTransactionId: string;
  created: boolean;
}
export interface PaymentReversalResult {
  reversalId: string;
  paymentId: string;
  loanId: string;
  ledgerTransactionId: string;
  created: boolean;
  restoredPrincipal: number;
  restoredPenalty: number;
  restoredInterest: number;
  restoredCharge: number;
  releasedOverpayment: number;
  loanStatus: string;
  outstandingPrincipal: number;
}
export interface ReconciliationCommand { branchId: string; batchReference: string; expectedAmount: number; recordedAmount: number; submittedAmount: number; paymentIds: string[]; policyVersion: string; managerOverride: boolean; decision?: 'approve' | 'reject'; decisionReason?: string; }
export interface ReconciliationResult { reconciliationId: string; status: string; variance: number; decisionReason?: string | null; created?: boolean; }
export interface CollectionRecordResult {
  id: string;
  localId: string;
  idempotencyKey: string;
  branchId: string;
  paymentId: string | null;
  clientId: string | null;
  clientName: string | null;
  loanId: string | null;
  collectorId: string | null;
  amount: number;
  status: string;
  deviceId: string;
  paymentMethod: string | null;
  receiptReference: string | null;
  principalAmount: number;
  penaltyAmount: number;
  interestAmount: number;
  overpaymentAmount: number;
  capturedAt: string;
  createdAt: string;
  syncedAt: string | null;
}
export interface AssignedLoanOption { loanId: string; clientId: string; clientName: string; outstandingPrincipal: number; routeCode: string; }
export interface ReconciliationQueuePayment { paymentId: string; clientId: string | null; amount: number; receiptReference: string | null; status: string; principalAmount: number; penaltyAmount: number; interestAmount: number; overpaymentAmount: number; }
export interface ReconciliationQueueBatch { id: string; batchReference: string; branchId: string; collectionDate: string; expectedAmount: number; recordedAmount: number; submittedAmount: number; variance: number; status: string; decisionReason: string | null; reviewedAt: string | null; submittedBy: string; submittedByName: string | null; payments: ReconciliationQueuePayment[]; }
export interface HealthResult { service: string; database: string; }
export interface SessionProfile { userId: string; firebaseUid: string; role: string; branchId: string | null; clientId: string | null; permissions: string[]; }
export interface BranchOption { id: string; code: string; name: string; }
export interface PortalApplication { id: string; clientId: string; clientName: string; productName: string; branchId: string; requestedAmount: number; status: string; createdAt: string; submittedAt: string | null; }
export interface ApplicationTimelineEntry { id: string; fromState: string | null; toState: string; actorUserId: string | null; reason: string | null; createdAt: string; }
export interface ApplicationGuarantor { id: string; fullName: string; phone: string; relationship: string; consentMethod: string; consentRecordedAt: string; createdAt: string; }
export interface ApplicationCollateral { id: string; assetType: string; description: string; estimatedValue: number; currency: string; valuationDate: string | null; status: 'submitted' | 'verified' | 'rejected'; reviewReason: string | null; reviewedAt: string | null; createdAt: string; }
export interface ApplicationSecuritySnapshot { guarantors: ApplicationGuarantor[]; collateral: ApplicationCollateral[]; }
export interface ClientImportRow { rowNumber: number; externalRef: string; displayName: string; }
export interface ClientImportPreview { totalRows: number; validRows: number; issues: Array<{ rowNumber: number; code: string }>; }
export interface ChartAccount { code: string; name: string; category: 'asset' | 'liability' | 'equity' | 'income' | 'expense' | 'unclassified'; normalSide: 'debit' | 'credit'; active: boolean; systemDefined: boolean; updatedAt?: string; }
export interface AccountingPeriod { id: string; label: string; dateFrom: string; dateTo: string; status: 'open' | 'closed'; createdAt: string; closedAt: string | null; closeReason: string | null; debitTotal?: number; creditTotal?: number; unclassifiedActivity?: number; pendingReconciliationCount?: number; }
export interface FinancialStatementCurrency {
  currency: string;
  assets: Array<{ code: string; name: string; category: string; normalSide: string; currency: string; asOfBalance: number; periodActivity: number }>;
  liabilities: Array<{ code: string; name: string; category: string; normalSide: string; currency: string; asOfBalance: number; periodActivity: number }>;
  equity: Array<{ code: string; name: string; category: string; normalSide: string; currency: string; asOfBalance: number; periodActivity: number }>;
  income: Array<{ code: string; name: string; category: string; normalSide: string; currency: string; asOfBalance: number; periodActivity: number }>;
  expenses: Array<{ code: string; name: string; category: string; normalSide: string; currency: string; asOfBalance: number; periodActivity: number }>;
  unclassified: Array<{ code: string; name: string; category: string; normalSide: string; currency: string; asOfBalance: number; periodActivity: number }>;
  totals: { assets: number; liabilities: number; equity: number; income: number; expenses: number; currentEarnings: number; periodNetIncome: number; balanceSheetDifference: number; balanced: boolean; unclassifiedAsOf: number; unclassifiedPeriod: number; };
}
export interface FinancialStatements { filters: { from: string; to: string; asOf: string; branchId: string | null }; complete: boolean; byCurrency: FinancialStatementCurrency[]; }
export interface RestructureInstallment { dueOn: string; principalDue: number; interestDue: number; penaltyDue: number; }
export interface LoanRestructureRequest { id: string; loanId: string; reason: string; installments: RestructureInstallment[]; status: 'pending' | 'approved' | 'rejected'; submittedBy: string; submittedByName: string; submittedAt: string; reviewedBy: string | null; reviewedByName: string | null; reviewedAt: string | null; decisionReason: string | null; }
export interface PortalLoan { id: string; clientId: string; clientName: string; branchId: string; principalAmount: number; outstandingPrincipal: number; status: string; createdAt: string; }
export interface PortalClient { id: string; externalRef: string; displayName: string; branchId: string; createdAt: string; }
export interface PortalProduct { id: string; code: string; name: string; currency: string; active: boolean; }
export interface PortalOverview {
  role: string;
  metrics: { clients: number; applications: number; submittedApplications: number; activeLoans: number; outstandingPrincipal: number; products: number };
  applications: PortalApplication[];
  loans: PortalLoan[];
  clients: PortalClient[];
  products: PortalProduct[];
}
export interface CreateClientCommand { branchId: string; externalRef: string; displayName: string; }
export interface CreateApplicationCommand { clientId: string; productId: string; branchId?: string; requestedAmount: number; }

export interface AssignmentRow { id: string; officerId: string; officerName: string; clientId: string; clientName: string; branchId: string; routeCode: string; effectiveFrom: string; effectiveTo: string | null; }
export interface UnassignedClient { clientId: string; clientName: string; branchId: string; }
export interface BranchCollector { officerId: string; officerName: string; role: 'collector' | 'officer'; branchId: string; }
export interface AssignmentWorkspace { assignments: AssignmentRow[]; unassignedClients: UnassignedClient[]; collectors: BranchCollector[]; }
export interface CreateAssignmentCommand { branchId: string; officerId: string; clientId: string; routeCode: string; effectiveFrom?: string; }

export class ApiRequestError extends Error {
  readonly code: string;
  readonly correlationId?: string;
  readonly status: number;
  constructor(code: string, message: string, correlationId?: string, status = 0) {
    super(message);
    this.name = 'ApiRequestError';
    this.code = code;
    this.correlationId = correlationId;
    this.status = status;
  }
}

const configuredApiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

export function apiUrl(path: string, apiBaseUrl?: string): string {
  const base = apiBaseUrl?.trim() ? apiBaseUrl.trim().replace(/\/+$/, '') : configuredApiBaseUrl;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

async function request<T>(path: string, init: RequestInit = {}, apiBaseUrl?: string): Promise<T> {
  const response = await fetch(apiUrl(path, apiBaseUrl), { ...init, headers: { Accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}), ...init.headers } });
  const body = await response.json() as ApiEnvelope<T>;
  if (!response.ok || !body.ok || body.data === undefined) throw new ApiRequestError(body.error?.code ?? 'API_REQUEST_FAILED', body.error?.message ?? 'API request failed', body.correlationId, response.status);
  return body.data;
}

export function getHealth(): Promise<HealthResult> { return request<HealthResult>('/health'); }
export function getSession(token: string): Promise<SessionProfile> { return request<SessionProfile>('/api/v1/session', { headers: { authorization: `Bearer ${token}` } }); }
export function getBranches(token: string): Promise<BranchOption[]> { return request<BranchOption[]>('/api/v1/branches', bearer(token)); }
export function postPayment(command: PaymentCommand, token?: string, apiBaseUrl = '', correlationId: string = crypto.randomUUID()): Promise<PaymentResult> { return request<PaymentResult>('/api/v1/payments', { method: 'POST', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'x-correlation-id': correlationId }, body: JSON.stringify(command) }, apiBaseUrl); }
export function reversePayment(id: string, command: { branchId: string; reason: string; idempotencyKey: string }, token: string): Promise<PaymentReversalResult> {
  return request<PaymentReversalResult>(`/api/v1/payments/${encodeURIComponent(id)}/reverse`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'x-correlation-id': crypto.randomUUID() }, body: JSON.stringify(command) });
}
export function postReconciliation(command: ReconciliationCommand, token: string, apiBaseUrl = ''): Promise<ReconciliationResult> { return request<ReconciliationResult>('/api/v1/reconciliations/post-batch', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'x-correlation-id': crypto.randomUUID() }, body: JSON.stringify(command) }, apiBaseUrl); }
export function getCollectionQueue(token: string, options: { branchId?: string; collectorId?: string; apiBaseUrl?: string } = {}): Promise<{ records: CollectionRecordResult[] }> {
  const params = new URLSearchParams();
  if (options.branchId) params.set('branchId', options.branchId);
  if (options.collectorId) params.set('collectorId', options.collectorId);
  return request<{ records: CollectionRecordResult[] }>(`/api/v1/collections/queue${params.size ? `?${params.toString()}` : ''}`, { headers: { authorization: `Bearer ${token}` } }, options.apiBaseUrl);
}
export function getAssignedLoans(token: string): Promise<{ loans: AssignedLoanOption[] }> {
  return request<{ loans: AssignedLoanOption[] }>('/api/v1/collections/assigned-loans', { headers: { authorization: `Bearer ${token}` } });
}
export function getReconciliationQueue(token: string, options: { branchId?: string; apiBaseUrl?: string } = {}): Promise<{ batches: ReconciliationQueueBatch[] }> {
  const params = new URLSearchParams();
  if (options.branchId) params.set('branchId', options.branchId);
  return request<{ batches: ReconciliationQueueBatch[] }>(`/api/v1/reconciliations/queue${params.size ? `?${params.toString()}` : ''}`, { headers: { authorization: `Bearer ${token}` } }, options.apiBaseUrl);
}
export function getManagerReport(token: string, options: { branchId?: string; asOf?: string; from?: string; to?: string; fresh?: boolean } = {}): Promise<ManagerReportingSnapshot> {
  const params = new URLSearchParams();
  if (options.branchId) params.set('branchId', options.branchId);
  if (options.asOf) params.set('asOf', options.asOf);
  if (options.from) params.set('from', options.from);
  if (options.to) params.set('to', options.to);
  if (options.fresh) params.set('fresh', 'true');
  return request<ManagerReportingSnapshot>(`/api/v1/reports/manager${params.size ? `?${params.toString()}` : ''}`, { headers: { authorization: `Bearer ${token}` } });
}
export function getAccountantReport(token: string, options: { branchId?: string; asOf?: string; from?: string; to?: string; fresh?: boolean } = {}): Promise<AccountantReportingSnapshot> {
  const params = new URLSearchParams();
  if (options.branchId) params.set('branchId', options.branchId);
  if (options.asOf) params.set('asOf', options.asOf);
  if (options.from) params.set('from', options.from);
  if (options.to) params.set('to', options.to);
  if (options.fresh) params.set('fresh', 'true');
  return request<AccountantReportingSnapshot>(`/api/v1/reports/accountant${params.size ? `?${params.toString()}` : ''}`, { headers: { authorization: `Bearer ${token}` } });
}
export interface ParThresholdConfig { par30Days: number; par60Days: number; par90Days: number; updatedBy: string | null; updatedAt: string; }
export function getParThresholds(token: string): Promise<ParThresholdConfig> {
  return request<ParThresholdConfig>('/api/v1/reporting/par-thresholds', { headers: { authorization: `Bearer ${token}` } });
}
export function updateParThresholds(token: string, input: { par30Days: number; par60Days: number; par90Days: number }): Promise<ParThresholdConfig> {
  return request<ParThresholdConfig>('/api/v1/reporting/par-thresholds', { method: 'PATCH', headers: { authorization: `Bearer ${token}`, 'x-correlation-id': crypto.randomUUID() }, body: JSON.stringify(input) });
}
export interface ManagedLoanProduct {
  id: string;
  code: string;
  name: string;
  currency: string;
  active: boolean;
  annualRatePercent: number;
  installments: number;
  repaymentCycle: 'monthly' | 'biweekly';
  gracePeriodDays: number;
}
export function getManagedLoanProducts(token: string): Promise<ManagedLoanProduct[]> {
  return request<ManagedLoanProduct[]>('/api/v1/loan-products', { headers: { authorization: `Bearer ${token}` } });
}
export function updateManagedLoanProductTerms(token: string, id: string, input: Pick<ManagedLoanProduct, 'annualRatePercent' | 'installments' | 'repaymentCycle' | 'gracePeriodDays'>): Promise<ManagedLoanProduct> {
  return request<ManagedLoanProduct>(`/api/v1/loan-products/${encodeURIComponent(id)}/terms`, {
    method: 'PATCH',
    headers: { authorization: `Bearer ${token}`, 'x-correlation-id': crypto.randomUUID() },
    body: JSON.stringify(input),
  });
}
export function getCollectorReport(token: string, options: { branchId?: string; collectorId?: string; asOf?: string; from?: string; to?: string } = {}): Promise<CollectorReportingSnapshot> {
  const params = new URLSearchParams();
  if (options.branchId) params.set('branchId', options.branchId);
  if (options.collectorId) params.set('collectorId', options.collectorId);
  if (options.asOf) params.set('asOf', options.asOf);
  if (options.from) params.set('from', options.from);
  if (options.to) params.set('to', options.to);
  return request<CollectorReportingSnapshot>(`/api/v1/reports/collector${params.size ? `?${params.toString()}` : ''}`, { headers: { authorization: `Bearer ${token}` } });
}
export function getPortalOverview(token: string): Promise<PortalOverview> {
  return request<PortalOverview>('/api/v1/portal/overview', { headers: { authorization: `Bearer ${token}` } });
}
export function createClient(command: CreateClientCommand, token: string): Promise<PortalClient> {
  return request<PortalClient>('/api/v1/clients', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
}
export function createLoanApplication(command: CreateApplicationCommand, token: string): Promise<PortalApplication> {
  return request<PortalApplication>('/api/v1/loan-applications', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
}
export function submitLoanApplication(id: string, token: string): Promise<{ id: string; status: string }> {
  return request<{ id: string; status: string }>(`/api/v1/loan-applications/${id}/submit`, { method: 'POST', headers: { authorization: `Bearer ${token}` } });
}
export function reviewApplicationKyc(id: string, command: { status: 'verified' | 'rejected'; verificationMethod: string; evidenceNotes: string }, token: string): Promise<{ id: string; applicationStatus: string; kycStatus: string }> {
  return request<{ id: string; applicationStatus: string; kycStatus: string }>(`/api/v1/loan-applications/${id}/kyc`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
}
export function assessApplicationRisk(id: string, command: { score: number; riskGrade: string; status: 'approved' | 'declined'; policyVersion: string; rationale: string }, token: string): Promise<{ id: string; applicationStatus: string; riskStatus: string }> {
  return request<{ id: string; applicationStatus: string; riskStatus: string }>(`/api/v1/loan-applications/${id}/risk`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
}
export function getApplicationTimeline(id: string, token: string): Promise<ApplicationTimelineEntry[]> {
  return request<ApplicationTimelineEntry[]>(`/api/v1/loan-applications/${id}/timeline`, { headers: { authorization: `Bearer ${token}` } });
}
export function getApplicationSecurity(id: string, token: string): Promise<ApplicationSecuritySnapshot> {
  return request<ApplicationSecuritySnapshot>(`/api/v1/loan-applications/${encodeURIComponent(id)}/security`, bearer(token));
}
export function addApplicationGuarantor(id: string, command: Omit<ApplicationGuarantor, 'id' | 'consentRecordedAt' | 'createdAt'> & { consentConfirmed: true }, token: string): Promise<{ id: string }> {
  return request<{ id: string }>(`/api/v1/loan-applications/${encodeURIComponent(id)}/guarantors`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
}
export function addApplicationCollateral(id: string, command: Omit<ApplicationCollateral, 'id' | 'status' | 'reviewReason' | 'reviewedAt' | 'createdAt' | 'valuationDate'> & { valuationDate?: string }, token: string): Promise<{ id: string; status: string }> {
  return request<{ id: string; status: string }>(`/api/v1/loan-applications/${encodeURIComponent(id)}/collateral`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
}
export function reviewApplicationCollateral(id: string, command: { status: 'verified' | 'rejected'; reason: string }, token: string): Promise<{ id: string; status: string }> {
  return request<{ id: string; status: string }>(`/api/v1/application-collateral/${encodeURIComponent(id)}/review`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
}
export function listLoanRestructureRequests(id: string, token: string): Promise<LoanRestructureRequest[]> {
  return request<LoanRestructureRequest[]>(`/api/v1/loans/${encodeURIComponent(id)}/restructures`, bearer(token));
}
export function createLoanRestructure(id: string, command: { reason: string; installments: RestructureInstallment[] }, token: string): Promise<{ id: string; status: string }> {
  return request<{ id: string; status: string }>(`/api/v1/loans/${encodeURIComponent(id)}/restructures`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
}
export function reviewLoanRestructure(id: string, command: { decision: 'approve' | 'reject'; reason: string }, token: string): Promise<{ id: string; status: string }> {
  return request<{ id: string; status: string }>(`/api/v1/loan-restructures/${encodeURIComponent(id)}/decision`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
}
export function previewClientImport(command: { branchId: string; rows: ClientImportRow[] }, token: string): Promise<ClientImportPreview> {
  return request<ClientImportPreview>('/api/v1/clients/import/preview', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
}
export function commitClientImport(command: { branchId: string; idempotencyKey: string; rows: ClientImportRow[] }, token: string): Promise<{ batchId: string; importedCount: number; created: boolean }> {
  return request<{ batchId: string; importedCount: number; created: boolean }>('/api/v1/clients/import', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
}
export function listChartAccounts(token: string): Promise<ChartAccount[]> {
  return request<ChartAccount[]>('/api/v1/accounting/accounts', bearer(token));
}
export function createChartAccount(command: Omit<ChartAccount, 'active' | 'systemDefined' | 'updatedAt'>, token: string): Promise<ChartAccount> {
  return request<ChartAccount>('/api/v1/accounting/accounts', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
}
export function updateChartAccount(code: string, command: Omit<ChartAccount, 'code' | 'systemDefined' | 'updatedAt'>, token: string): Promise<ChartAccount> {
  return request<ChartAccount>(`/api/v1/accounting/accounts/${encodeURIComponent(code)}`, { method: 'PATCH', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
}
export function getFinancialStatements(token: string, options: { from?: string; to?: string; asOf?: string; branchId?: string } = {}): Promise<FinancialStatements> {
  return request<FinancialStatements>(`/api/v1/accounting/statements${readQuery(options)}`, bearer(token));
}
export function listAccountingPeriods(token: string): Promise<AccountingPeriod[]> {
  return request<AccountingPeriod[]>('/api/v1/accounting/periods', bearer(token));
}
export function createAccountingPeriod(command: { label: string; dateFrom: string; dateTo: string }, token: string): Promise<AccountingPeriod> {
  return request<AccountingPeriod>('/api/v1/accounting/periods', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
}
export function closeAccountingPeriod(id: string, reason: string, token: string): Promise<{ periodId: string; status: string; created: boolean }> {
  return request<{ periodId: string; status: string; created: boolean }>(`/api/v1/accounting/periods/${encodeURIComponent(id)}/close`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ reason }) });
}
export function decideApplication(id: string, command: { decision: 'approve' | 'reject'; reason: string }, token: string): Promise<{ id: string; status: string; loanId?: string }> {
  return request<{ id: string; status: string; loanId?: string }>(`/api/v1/loan-applications/${id}/decision`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
}
export function disburseLoan(id: string, command: { disbursementReference: string; idempotencyKey: string }, token: string): Promise<{ loanId: string; status: string; disbursementReference: string; amount: number; created: boolean }> {
  return request<{ loanId: string; status: string; disbursementReference: string; amount: number; created: boolean }>(`/api/v1/loans/${id}/disburse`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(command) });
}
export function transitionLoanStatus(id: string, command: { status: 'active' | 'overdue' | 'defaulted' | 'written_off' | 'completed'; reason: string; writeOffAccountCode?: string }, token: string): Promise<{ loanId: string; status: string }> {
  return request<{ loanId: string; status: string }>(`/api/v1/loans/${encodeURIComponent(id)}/status`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'x-correlation-id': crypto.randomUUID() }, body: JSON.stringify(command) });
}

// ---------------------------------------------------------------------------
// Phase 1 read API (GET only). Appended to client/src/services/api.ts so it
// reuses the module-private request() and ApiRequestError.
// Row shapes are intentionally loose until the Phase 3 list screens pin them.
// ---------------------------------------------------------------------------
export type ListRow = Record<string, unknown>;
/** Shape: { applications: { draft: n, ... }, loans: { ..., due_today: n }, payments: { ... } } */
export type QueueCounts = Record<string, Record<string, number> | undefined> & {
  offline_queue?: { pending: number; stale: number };
};
export interface Paged<T = ListRow> { items: T[]; total: number; page: number; pageSize: number }
export interface ListParams { page?: number; pageSize?: number; q?: string; queue?: string; status?: string; product?: string; from?: string; to?: string; branchId?: string }
export interface SearchResults { clients?: ListRow[]; loans?: ListRow[]; applications?: ListRow[]; receipts?: ListRow[] }
export interface FieldCollectionRecordListRow {
  id: string;
  localId: string;
  clientId: string | null;
  clientName: string | null;
  collectorId: string | null;
  collectorName: string | null;
  branchId: string;
  amount: number;
  capturedAt: string;
  ageDays: number;
  status: string;
  syncedAt: string | null;
  paymentId: string | null;
  receiptReference: string | null;
}
export interface FieldCollectionRecordList {
  items: FieldCollectionRecordListRow[];
  total: number;
  page: number;
  pageSize: number;
  summary: { pending: number; stale: number };
}

function readQuery(params: object): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  return search.size ? `?${search.toString()}` : '';
}
function bearer(token: string): RequestInit { return { headers: { authorization: `Bearer ${token}` } }; }

export function getQueueCounts(token: string, options: { branchId?: string } = {}): Promise<QueueCounts> {
  return request<QueueCounts>(`/api/v1/queues/counts${readQuery(options)}`, bearer(token));
}
export function listLoanApplications(token: string, params: ListParams = {}): Promise<Paged> {
  return request<Paged>(`/api/v1/loan-applications${readQuery(params)}`, bearer(token));
}
export function listLoans(token: string, params: ListParams = {}): Promise<Paged> {
  return request<Paged>(`/api/v1/loans${readQuery(params)}`, bearer(token));
}
export function listClients(token: string, params: ListParams = {}): Promise<Paged> {
  return request<Paged>(`/api/v1/clients${readQuery(params)}`, bearer(token));
}
export interface KycQueueItem { clientId: string; clientRef: string; clientName: string; branchId: string; branchName: string; kycId: string | null; status: 'pending' | 'verified' | 'rejected'; verificationMethod: string | null; evidenceNotes: string | null; reason: string | null; reviewedBy: string | null; reviewedAt: string | null; createdAt: string }
export function getKycQueue(token: string, options: { branchId?: string; status?: 'pending' | 'verified' | 'rejected' } = {}): Promise<{ items: KycQueueItem[] }> {
  return request<{ items: KycQueueItem[] }>(`/api/v1/kyc/queue${readQuery(options)}`, bearer(token));
}
export function updateClientKyc(clientId: string, command: { branchId: string; status: 'pending' | 'verified' | 'rejected'; verificationMethod: string; evidenceNotes: string }, token: string): Promise<{ id: string; clientId: string; status: string; reviewedBy: string | null }> {
  return request<{ id: string; clientId: string; status: string; reviewedBy: string | null }>(`/api/v1/clients/${encodeURIComponent(clientId)}/kyc`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'x-correlation-id': crypto.randomUUID() }, body: JSON.stringify(command) });
}
export interface InboxNotification { id: string; kind: string; title: string; body: string; href: string; branchId: string | null; createdAt: string; readAt: string | null }
export function getNotifications(token: string, options: { unreadOnly?: boolean; limit?: number } = {}): Promise<{ items: InboxNotification[]; unreadCount: number }> {
  return request<{ items: InboxNotification[]; unreadCount: number }>(`/api/v1/notifications${readQuery({ unreadOnly: options.unreadOnly ? 'true' : undefined, limit: options.limit })}`, bearer(token));
}
export function markNotificationRead(id: string, token: string): Promise<{ id: string; readAt: string }> {
  return request<{ id: string; readAt: string }>(`/api/v1/notifications/${encodeURIComponent(id)}/read`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'x-correlation-id': crypto.randomUUID() } });
}
export function markAllNotificationsRead(token: string): Promise<{ updatedCount: number }> {
  return request<{ updatedCount: number }>('/api/v1/notifications/read-all', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'x-correlation-id': crypto.randomUUID() } });
}
export function listPayments(token: string, params: ListParams = {}): Promise<Paged> {
  return request<Paged>(`/api/v1/payments${readQuery(params)}`, bearer(token));
}
export function listFieldCollectionRecords(token: string, params: ListParams & { staleOnly?: boolean } = {}): Promise<FieldCollectionRecordList> {
  return request<FieldCollectionRecordList>(`/api/v1/field-collection-records${readQuery(params)}`, bearer(token));
}
export function getLoanApplicationRecord(id: string, token: string): Promise<ListRow> {
  return request<ListRow>(`/api/v1/loan-applications/${encodeURIComponent(id)}`, bearer(token));
}
export function getLoanRecord(id: string, token: string): Promise<ListRow> {
  return request<ListRow>(`/api/v1/loans/${encodeURIComponent(id)}`, bearer(token));
}
export function getClientRecord(id: string, token: string): Promise<ListRow> {
  return request<ListRow>(`/api/v1/clients/${encodeURIComponent(id)}`, bearer(token));
}
export function searchAll(token: string, q: string): Promise<SearchResults> {
  return request<SearchResults>(`/api/v1/search${readQuery({ q })}`, bearer(token));
}
export function getAuditTrail(token: string, params: { entityType?: string; entityId?: string; page?: number; pageSize?: number }): Promise<Paged> {
  return request<Paged>(`/api/v1/audit${readQuery(params)}`, bearer(token));
}
export function getAssignmentWorkspace(token: string, options: { branchId?: string; apiBaseUrl?: string } = {}): Promise<AssignmentWorkspace> {
  return request<AssignmentWorkspace>(`/api/v1/collector-assignments${readQuery({ branchId: options.branchId })}`, bearer(token), options.apiBaseUrl);
}
export function createCollectorAssignment(command: CreateAssignmentCommand, token: string, apiBaseUrl = ''): Promise<AssignmentRow> {
  return request<AssignmentRow>('/api/v1/collector-assignments', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'x-correlation-id': crypto.randomUUID() }, body: JSON.stringify(command) }, apiBaseUrl);
}
export function updateAssignmentRouteCode(id: string, routeCode: string, token: string, apiBaseUrl = ''): Promise<{ id: string; updated: boolean }> {
  return request<{ id: string; updated: boolean }>(`/api/v1/collector-assignments/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { authorization: `Bearer ${token}`, 'x-correlation-id': crypto.randomUUID() }, body: JSON.stringify({ routeCode }) }, apiBaseUrl);
}
export function endCollectorAssignment(id: string, token: string, options: { effectiveTo?: string; apiBaseUrl?: string } = {}): Promise<{ id: string; unassigned: boolean }> {
  return request<{ id: string; unassigned: boolean }>(`/api/v1/collector-assignments/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { authorization: `Bearer ${token}`, 'x-correlation-id': crypto.randomUUID() }, body: JSON.stringify(options.effectiveTo ? { effectiveTo: options.effectiveTo } : {}) }, options.apiBaseUrl);
}
