// Native DTOs preserve original terminology. No balances are computed here.
import { z } from "zod";
import {
  id,
  numeric,
  text,
  requestKey,
  moneyInput,
  clientRow,
  applicationRow,
  paymentRow,
  paged,
  loose,
} from "./schemas";
import { ApiError } from "../contract";
import { UpfundTransport } from "./transport";

export const applicationDetail = applicationRow.extend({
  verificationMethod: z.string().nullable().optional(),
  kycEvidenceNotes: z.string().nullable().optional(),
  kycStatus: z.string().nullable().optional(),
  riskScore: numeric.nullable().optional(),
  riskGrade: z.string().nullable().optional(),
  riskStatus: z.string().nullable().optional(),
  riskPolicyVersion: z.string().nullable().optional(),
  riskRationale: z.string().nullable().optional(),
});
export const loanRow = z.object({
  id,
  applicationId: id.optional(),
  clientId: id,
  clientName: z.string().optional(),
  branchId: id,
  clientExternalRef: z.string().optional(),
  principalAmount: numeric,
  outstandingPrincipal: numeric,
  status: z.string(),
  createdAt: z.string().optional(),
});
const due = z.object({
  id,
  dueOn: z.string(),
  principalDue: numeric,
  principalPaid: numeric,
  interestDue: numeric,
  interestPaid: numeric,
  penaltyDue: numeric,
  penaltyPaid: numeric,
  chargeDue: numeric,
  chargePaid: numeric,
  status: z.string(),
});
export const scheduleRow = z.object({
  loan: loanRow,
  installments: z.array(due.extend({ remainingAmount: numeric })),
});
export const loanDetail = loanRow.extend({
  schedule: z.array(due),
  payments: z.array(
    z.object({
      id,
      amount: numeric,
      status: z.string(),
      receiptReference: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
});
export const productRow = z.object({
  id,
  code: z.string(),
  name: z.string(),
  currency: z.string(),
  active: z.boolean(),
  annualRatePercent: numeric,
  installments: z.number().int(),
  repaymentCycle: z.enum(["monthly", "biweekly"]),
  gracePeriodDays: z.number().int().optional(),
});
const par = z.object({ amount: numeric, ratio: numeric, loanCount: z.number() });
export const reportRow = z.object({
  generatedAt: z.string().optional(),
  filters: z.object({
    asOf: z.string(),
    from: z.string(),
    to: z.string(),
    branchId: z.string().nullable(),
  }),
  summary: z.object({
    portfolioOutstanding: numeric,
    activeLoans: z.number(),
    scheduledAmount: numeric,
    realizedDueAmount: numeric,
    collectionEfficiency: numeric,
    par30: par,
    par60: par,
    par90: par,
    disbursementCount: z.number(),
    disbursementAmount: numeric,
  }),
  dailyCollections: z.array(loose),
  collectionBreakdown: z.array(loose),
  branchPerformance: z.array(loose),
  allocations: loose,
  openReconciliations: loose,
});
export const timelineRow = z.array(
  z.object({
    id,
    fromState: z.string().nullable(),
    toState: z.string(),
    actorUserId: z.string().nullable(),
    reason: z.string().nullable(),
    createdAt: z.string(),
  }),
);
const accountTerms = z.object({
  name: text.min(2).max(120),
  category: z.enum(["asset", "liability", "equity", "income", "expense", "unclassified"]),
  normalSide: z.enum(["debit", "credit"]),
});
const dateInput = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const importRows = z
  .array(
    z.object({
      rowNumber: z.number().int().min(2),
      externalRef: z.string().max(256),
      displayName: z.string().max(256),
    }),
  )
  .min(1)
  .max(500);
export const nativeInputs = {
  createClient: z.object({
    branchId: id.optional(),
    externalRef: text.max(128),
    displayName: text.max(160),
  }),
  createApplication: z.object({
    branchId: id.optional(),
    clientId: id,
    productId: id,
    requestedAmount: moneyInput,
  }),
  recordPayment: z.object({
    loanId: id,
    branchId: id.optional(),
    clientId: id.optional(),
    amount: moneyInput,
    method: z.enum(["cash", "mobile_money"]),
    receiptReference: text.max(128).optional(),
    requestKey,
  }),
  reversePayment: z.object({
    paymentId: id,
    branchId: id.optional(),
    reason: text.min(3).max(1000),
    requestKey,
  }),
  createAccount: accountTerms.extend({
    code: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{1,63}$/),
  }),
  updateAccount: accountTerms.extend({ code: text.min(2).max(64), active: z.boolean() }),
  createPeriod: z
    .object({ label: text.min(2).max(80), dateFrom: dateInput, dateTo: dateInput })
    .refine((d) => d.dateFrom <= d.dateTo, {
      path: ["dateTo"],
      message: "End must be on or after start.",
    }),
  closePeriod: z.object({ periodId: id, reason: text.min(3).max(500) }),
  proposeRestructure: z.object({
    loanId: id,
    reason: text.min(3).max(1000),
    installments: z
      .array(
        z.object({
          dueOn: dateInput,
          principalDue: z.number().int().nonnegative(),
          interestDue: z.number().int().nonnegative(),
          penaltyDue: z.number().int().nonnegative(),
        }),
      )
      .min(1)
      .max(60),
  }),
  decideRestructure: z.object({
    restructureId: id,
    decision: z.enum(["approve", "reject"]),
    reason: text.min(3).max(500),
  }),
  createAssignment: z.object({
    branchId: id,
    officerId: id,
    clientId: id,
    routeCode: text.max(80),
    effectiveFrom: dateInput.optional(),
  }),
  updateAssignment: z.object({ assignmentId: id, routeCode: text.max(80) }),
  endAssignment: z.object({ assignmentId: id, effectiveTo: dateInput.optional() }),
  previewImport: z.object({ branchId: id, rows: importRows }),
  commitImport: z.object({ branchId: id, rows: importRows, requestKey }),
  clientKyc: z.object({
    clientId: id,
    branchId: id,
    status: z.enum(["pending", "verified", "rejected"]),
    verificationMethod: text.min(2).max(120),
    evidenceNotes: text.min(5).max(4000),
  }),
  saveParThresholds: z
    .object({
      par30Days: z.number().int().positive(),
      par60Days: z.number().int().positive(),
      par90Days: z.number().int().positive(),
    })
    .refine((d) => d.par30Days < d.par60Days && d.par60Days < d.par90Days, {
      message: "PAR windows must increase.",
      path: ["par60Days"],
    }),
  addGuarantor: z.object({
    applicationId: id,
    fullName: text.min(2).max(160),
    phone: text.min(7).max(32),
    relationship: text.min(2).max(80),
    consentMethod: text.min(2).max(80),
    consentConfirmed: z.literal(true),
  }),
  addCollateral: z.object({
    applicationId: id,
    assetType: text.min(2).max(80),
    description: text.min(3).max(1000),
    estimatedValue: moneyInput,
    currency: z.string().regex(/^[A-Z]{3}$/),
    valuationDate: dateInput.optional(),
  }),
  reviewCollateral: z.object({
    collateralId: id,
    status: z.enum(["verified", "rejected"]),
    reason: text.min(3).max(500),
  }),
  reviewKyc: z.object({
    applicationId: id,
    approve: z.boolean(),
    verificationMethod: text.max(100),
    evidenceNotes: text.max(2000),
  }),
  assessRisk: z.object({
    applicationId: id,
    score: z.number().int().min(0).max(100),
    riskGrade: text.max(20),
    status: z.enum(["approved", "declined"]),
    policyVersion: text.max(64),
    rationale: text.max(2000),
  }),
  decideApplication: z.object({
    applicationId: id,
    decision: z.enum(["approve", "reject"]),
    reason: text.max(500),
  }),
  disburse: z.object({ loanId: id, reference: text.max(128), requestKey }),
  postBatch: z.object({
    branchId: id,
    batchReference: text.max(128),
    expectedAmount: z.number().int().nonnegative(),
    recordedAmount: z.number().int().nonnegative(),
    submittedAmount: z.number().int().nonnegative(),
    paymentIds: z.array(id),
    policyVersion: text.max(64),
    managerOverride: z.boolean().optional(),
    decision: z.enum(["approve", "reject"]).optional(),
    decisionReason: text.max(500).optional(),
  }),
  saveProductTerms: z.object({
    productId: z.string().uuid(),
    annualRatePercent: z.number().min(0).max(9999.99),
    installments: z.number().int().positive(),
    repaymentCycle: z.enum(["monthly", "biweekly"]),
    gracePeriodDays: z.number().int().min(0).max(365),
  }),
  transitionLoan: z.object({
    loanId: id,
    status: z.enum(["active", "overdue", "defaulted", "written_off", "completed"]),
    reason: text.max(500),
    writeOffAccountCode: z.string().trim().min(2).max(64).optional(),
  }),
};
export type NativeApplication = z.infer<typeof applicationDetail>;
export type NativeLoan = z.infer<typeof loanRow>;
export type NativePayment = z.infer<typeof paymentRow>;
export type NativeProduct = z.infer<typeof productRow>;
export type NativeInputs = { [K in keyof typeof nativeInputs]: z.infer<(typeof nativeInputs)[K]> };
export type NativeList = "clients" | "applications" | "loans" | "payments";
export type NativeRows = {
  clients: z.infer<typeof clientRow>;
  applications: NativeApplication;
  loans: NativeLoan;
  payments: NativePayment;
};
export interface NativePageQuery {
  page?: number;
  pageSize?: number;
  q?: string;
  queue?: string;
  from?: string;
  to?: string;
  product?: string;
}
export type NativeRange = { from?: string; to?: string; asOf?: string; branchId?: string };
/** Only values that were filled in reach the address. */
function queryText(values: object): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== "" && value !== false) query.set(key, String(value));
  return query.size ? `?${query}` : "";
}
/** What the original says after a payment: how it split the money, and what principal is left. */
export const paymentResult = z.object({
  paymentId: id,
  receiptReference: z.string().nullable(),
  principalAmount: numeric,
  penaltyAmount: numeric,
  interestAmount: numeric,
  chargeAmount: numeric.optional(),
  overpaymentAmount: numeric,
  outstandingPrincipal: numeric,
  loanStatus: z.string(),
  created: z.boolean(),
});
export const reversalResult = z.object({
  reversalId: id,
  paymentId: id,
  created: z.boolean(),
  restoredPrincipal: numeric.optional(),
  restoredInterest: numeric.optional(),
  restoredPenalty: numeric.optional(),
  releasedOverpayment: numeric.optional(),
  loanStatus: z.string().optional(),
  outstandingPrincipal: numeric.optional(),
});
const notificationRow = z.object({
  id,
  kind: z.string().optional(),
  title: z.string(),
  body: z.string(),
  href: z.string().nullable(),
  createdAt: z.string(),
  readAt: z.string().nullable(),
});
const pathId = (value: string) => encodeURIComponent(id.parse(value));
const appResult = z.object({ id, status: z.string() });

export function createNative(http: UpfundTransport, branch: () => Promise<string>) {
  /** An administrator's chosen branch. Nobody else can change it, and the original checks it on every request. */
  const scope: { branchId: string | null } = { branchId: null };
  const chosen = () => (scope.branchId ? { branchId: scope.branchId } : {});
  const place = async (given: string | undefined) => given ?? (await branch());
  async function list<K extends NativeList>(
    name: K,
    q: NativePageQuery = {},
    signal?: AbortSignal,
  ): Promise<{ items: NativeRows[K][]; total: number; page: number; pageSize: number }> {
    const pageSize = q.pageSize ?? 25;
    const query = queryText({ ...chosen(), ...q, page: Math.max(1, q.page ?? 1), pageSize });
    const schema = {
      clients: clientRow,
      applications: applicationDetail,
      loans: loanRow,
      payments: paymentRow,
    }[name];
    const data = await http.request(
      `/api/v1/${name === "applications" ? "loan-applications" : name}${query}`,
      paged(schema),
      undefined,
      signal,
    );
    if (data.page !== Math.max(1, q.page ?? 1) || data.pageSize !== pageSize)
      throw new ApiError(
        "NOT_AVAILABLE",
        "Original Upfund returned a different page; refresh rather than treating it as complete.",
      );
    return data as { items: NativeRows[K][]; total: number; page: number; pageSize: number };
  }
  return {
    scope,
    list,
    createClient: async (d: NativeInputs["createClient"]) => {
      const x = nativeInputs.createClient.parse(d);
      return http.request("/api/v1/clients", clientRow, {
        ...x,
        branchId: await place(x.branchId),
      });
    },
    createApplication: async (d: NativeInputs["createApplication"]) => {
      const x = nativeInputs.createApplication.parse(d);
      return http.request("/api/v1/loan-applications", appResult, {
        ...x,
        branchId: await place(x.branchId),
      });
    },
    recordPayment: async (d: NativeInputs["recordPayment"]) => {
      const { method, requestKey, branchId, ...x } = nativeInputs.recordPayment.parse(d);
      return http.request("/api/v1/payments", paymentResult, {
        ...x,
        paymentMethod: method,
        idempotencyKey: requestKey,
        branchId: await place(branchId),
      });
    },
    reversePayment: async (d: NativeInputs["reversePayment"]) => {
      const { paymentId, requestKey, branchId, reason } = nativeInputs.reversePayment.parse(d);
      return http.request(`/api/v1/payments/${pathId(paymentId)}/reverse`, reversalResult, {
        reason,
        idempotencyKey: requestKey,
        branchId: await place(branchId),
      });
    },
    notifications: (unreadOnly = false) =>
      http.request(
        `/api/v1/notifications${queryText({ unreadOnly, limit: 100 })}`,
        z.object({ items: z.array(notificationRow), unreadCount: z.number().optional() }),
      ),
    markAllNotificationsRead: () => http.request("/api/v1/notifications/read-all", loose, {}),
    collections: async () =>
      http.request(
        `/api/v1/collections/queue?${new URLSearchParams({ branchId: await branch(), limit: "100" })}`,
        z.object({ records: z.array(loose) }),
      ),
    assignedLoans: () =>
      http.request("/api/v1/collections/assigned-loans", z.object({ loans: z.array(loose) })),
    fieldRecords: (
      q: { page?: number; q?: string; status?: string; staleOnly?: boolean } = {},
    ) =>
      http.request(
        `/api/v1/field-collection-records${queryText({ ...chosen(), ...q, page: Math.max(1, q.page ?? 1), pageSize: 25 })}`,
        paged(loose).extend({
          summary: z.object({ pending: z.number(), stale: z.number() }).optional(),
        }),
      ),
    assignments: async () =>
      http.request(
        `/api/v1/collector-assignments?${new URLSearchParams({ branchId: await branch() })}`,
        z.object({
          assignments: z.array(loose),
          unassignedClients: z.array(loose),
          collectors: z.array(loose),
        }),
      ),
    restructures: (loanId: string) =>
      http.request(`/api/v1/loans/${pathId(loanId)}/restructures`, z.array(loose)),
    proposeRestructure: (d: NativeInputs["proposeRestructure"]) => {
      const { loanId, ...body } = nativeInputs.proposeRestructure.parse(d);
      return http.request(`/api/v1/loans/${pathId(loanId)}/restructures`, loose, body);
    },
    decideRestructure: (d: NativeInputs["decideRestructure"]) => {
      const { restructureId, ...body } = nativeInputs.decideRestructure.parse(d);
      return http.request(
        `/api/v1/loan-restructures/${pathId(restructureId)}/decision`,
        loose,
        body,
      );
    },
    createAssignment: (d: NativeInputs["createAssignment"]) =>
      http.request("/api/v1/collector-assignments", loose, nativeInputs.createAssignment.parse(d)),
    updateAssignment: (d: NativeInputs["updateAssignment"]) => {
      const { assignmentId, ...body } = nativeInputs.updateAssignment.parse(d);
      return http.request(
        `/api/v1/collector-assignments/${pathId(assignmentId)}`,
        z.object({ id, updated: z.boolean() }),
        body,
        undefined,
        "PATCH",
      );
    },
    endAssignment: (d: NativeInputs["endAssignment"]) => {
      const { assignmentId, ...body } = nativeInputs.endAssignment.parse(d);
      return http.request(
        `/api/v1/collector-assignments/${pathId(assignmentId)}`,
        z.object({ id, unassigned: z.boolean() }),
        body,
        undefined,
        "DELETE",
      );
    },
    previewImport: (d: NativeInputs["previewImport"]) =>
      http.request(
        "/api/v1/clients/import/preview",
        z.object({ totalRows: z.number(), validRows: z.number(), issues: z.array(loose) }),
        nativeInputs.previewImport.parse(d),
      ),
    commitImport: (d: NativeInputs["commitImport"]) => {
      const { requestKey, ...body } = nativeInputs.commitImport.parse(d);
      return http.request(
        "/api/v1/clients/import",
        z.object({
          batchId: id,
          importedCount: z.number().int().nonnegative(),
          created: z.boolean(),
        }),
        { ...body, idempotencyKey: requestKey },
      );
    },
    createAccount: (d: NativeInputs["createAccount"]) =>
      http.request("/api/v1/accounting/accounts", loose, nativeInputs.createAccount.parse(d)),
    updateAccount: (d: NativeInputs["updateAccount"]) => {
      const { code, ...body } = nativeInputs.updateAccount.parse(d);
      return http.request(
        `/api/v1/accounting/accounts/${pathId(code)}`,
        loose,
        body,
        undefined,
        "PATCH",
      );
    },
    createPeriod: (d: NativeInputs["createPeriod"]) =>
      http.request("/api/v1/accounting/periods", loose, nativeInputs.createPeriod.parse(d)),
    closePeriod: (d: NativeInputs["closePeriod"]) => {
      const { periodId, ...body } = nativeInputs.closePeriod.parse(d);
      return http.request(`/api/v1/accounting/periods/${pathId(periodId)}/close`, loose, body);
    },
    accountingAccounts: () => http.request("/api/v1/accounting/accounts", z.array(loose)),
    accountingPeriods: () => http.request("/api/v1/accounting/periods", z.array(loose)),
    accountingStatements: (q: NativeRange = {}) =>
      http.request(
        `/api/v1/accounting/statements${queryText({ ...chosen(), ...q })}`,
        z.object({
          filters: loose,
          complete: z.boolean(),
          byCurrency: z.array(
            z.object({
              currency: z.string(),
              assets: z.array(loose),
              liabilities: z.array(loose),
              equity: z.array(loose),
              income: z.array(loose),
              expenses: z.array(loose),
              unclassified: z.array(loose),
              totals: loose,
            }),
          ),
        }),
      ),
    branches: () =>
      http.request(
        "/api/v1/branches",
        z.array(z.object({ id, code: z.string(), name: z.string() })),
      ),
    kycQueue: (status?: string) =>
      http.request(`/api/v1/kyc/queue${queryText({ ...chosen(), status })}`, z.object({ items: z.array(loose) })),
    parThresholds: () =>
      http.request(
        "/api/v1/reporting/par-thresholds",
        z.object({
          par30Days: z.number(),
          par60Days: z.number(),
          par90Days: z.number(),
          updatedAt: z.string(),
          updatedBy: z.string().nullable(),
        }),
      ),
    security: (applicationId: string) =>
      http.request(
        `/api/v1/loan-applications/${pathId(applicationId)}/security`,
        z.object({ guarantors: z.array(loose), collateral: z.array(loose) }),
      ),
    clientKyc: (d: NativeInputs["clientKyc"]) => {
      const { clientId, ...body } = nativeInputs.clientKyc.parse(d);
      return http.request(
        `/api/v1/clients/${pathId(clientId)}/kyc`,
        z.object({ id, clientId: id, status: z.string(), reviewedBy: z.string().nullable() }),
        body,
      );
    },
    saveParThresholds: (d: NativeInputs["saveParThresholds"]) =>
      http.request(
        "/api/v1/reporting/par-thresholds",
        z.object({
          par30Days: z.number(),
          par60Days: z.number(),
          par90Days: z.number(),
          updatedAt: z.string(),
          updatedBy: z.string().nullable(),
        }),
        nativeInputs.saveParThresholds.parse(d),
        undefined,
        "PATCH",
      ),
    addGuarantor: (d: NativeInputs["addGuarantor"]) => {
      const { applicationId, ...body } = nativeInputs.addGuarantor.parse(d);
      return http.request(
        `/api/v1/loan-applications/${pathId(applicationId)}/guarantors`,
        z.object({ id }),
        body,
      );
    },
    addCollateral: (d: NativeInputs["addCollateral"]) => {
      const { applicationId, ...body } = nativeInputs.addCollateral.parse(d);
      return http.request(
        `/api/v1/loan-applications/${pathId(applicationId)}/collateral`,
        z.object({ id }),
        body,
      );
    },
    reviewCollateral: (d: NativeInputs["reviewCollateral"]) => {
      const { collateralId, ...body } = nativeInputs.reviewCollateral.parse(d);
      return http.request(
        `/api/v1/application-collateral/${pathId(collateralId)}/review`,
        loose,
        body,
      );
    },
    accountantReport: (q: NativeRange = {}) =>
      http.request(
        `/api/v1/reports/accountant${queryText({ ...chosen(), ...q })}`,
        z.object({
          filters: loose,
          journalEntries: z.array(loose),
          waterfallAllocations: z.array(loose),
          waterfallTotals: loose,
          trialBalance: z.array(loose),
          reconciliationOverrides: z.array(loose),
          varianceLogs: z.array(loose),
        }),
      ),
    collectorReport: (q: NativeRange = {}) =>
      http.request(
        `/api/v1/reports/collector${queryText({ ...chosen(), ...q })}`,
        z.object({
          filters: loose,
          targetProgress: loose,
          routes: z.array(loose),
          assignedClientSchedules: z.array(loose),
          overdueWatchlist: z.array(loose),
          paymentMethods: z.array(loose),
          offlineQueue: z.array(loose),
        }),
      ),
    client: (clientId: string) => http.request(`/api/v1/clients/${pathId(clientId)}`, clientRow),
    application: (applicationId: string) =>
      http.request(`/api/v1/loan-applications/${pathId(applicationId)}`, applicationDetail),
    loan: (loanId: string) => http.request(`/api/v1/loans/${pathId(loanId)}`, loanDetail),
    schedule: (loanId: string) =>
      http.request(`/api/v1/loans/${pathId(loanId)}/schedule`, scheduleRow),
    applicationTimeline: (applicationId: string) =>
      http.request(`/api/v1/loan-applications/${pathId(applicationId)}/timeline`, timelineRow),
    products: () => http.request("/api/v1/loan-products", z.array(productRow)),
    portal: () =>
      http.request(
        "/api/v1/portal/overview",
        z.object({
          role: z.string(),
          metrics: z.object({
            clients: z.number(),
            applications: z.number(),
            submittedApplications: z.number(),
            activeLoans: z.number(),
            outstandingPrincipal: numeric,
            products: z.number(),
          }),
          products: z.array(productRow),
          applications: z.array(loose),
          clients: z.array(clientRow),
          loans: z.array(loanRow),
        }),
      ),
    managerReport: (q: NativeRange = {}) =>
      http.request(`/api/v1/reports/manager${queryText({ ...chosen(), ...q })}`, reportRow),
    queues: () =>
      http.request(
        `/api/v1/queues/counts${queryText(chosen())}`,
        z.object({
          applications: z.record(z.string(), z.number()),
          loans: z.record(z.string(), z.number()),
          payments: z.record(z.string(), z.number()),
          reconciliations: z.record(z.string(), z.number()),
          offline_queue: z.object({ pending: z.number(), stale: z.number() }),
        }),
      ),
    audit: (q: { page?: number; entityType?: string; entityId?: string } = {}) =>
      http.request(
        `/api/v1/audit${queryText({ ...chosen(), ...q, page: Math.max(1, q.page ?? 1), pageSize: 25 })}`,
        paged(
          z.object({
            id,
            actorName: z.string().nullable(),
            action: z.string(),
            entityType: z.string(),
            entityId: z.string().nullable(),
            createdAt: z.string(),
          }),
        ),
      ),
    search: (q: string) =>
      http.request(
        `/api/v1/search${queryText({ ...chosen(), q: z.string().trim().min(2).max(100).parse(q) })}`,
        z.object({
          clients: z.array(loose),
          loans: z.array(loose),
          applications: z.array(loose),
          receipts: z.array(loose),
        }),
      ),
    reconciliationQueue: async () =>
      http.request(
        `/api/v1/reconciliations/queue?${new URLSearchParams({ branchId: await branch(), limit: "100" })}`,
        z.object({ batches: z.array(loose) }),
      ),
    submitApplication: (applicationId: string) =>
      http.request(`/api/v1/loan-applications/${pathId(applicationId)}/submit`, appResult, {}),
    reviewKyc: (d: NativeInputs["reviewKyc"]) => {
      const x = nativeInputs.reviewKyc.parse(d);
      return http.request(
        `/api/v1/loan-applications/${pathId(x.applicationId)}/kyc`,
        z.object({ id, applicationStatus: z.string(), kycStatus: z.string() }),
        {
          status: x.approve ? "verified" : "rejected",
          verificationMethod: x.verificationMethod,
          evidenceNotes: x.evidenceNotes,
        },
      );
    },
    assessRisk: (d: NativeInputs["assessRisk"]) => {
      const { applicationId, ...body } = nativeInputs.assessRisk.parse(d);
      return http.request(
        `/api/v1/loan-applications/${pathId(applicationId)}/risk`,
        z.object({ id, applicationStatus: z.string(), riskStatus: z.string() }),
        body,
      );
    },
    decideApplication: (d: NativeInputs["decideApplication"]) => {
      const { applicationId, ...body } = nativeInputs.decideApplication.parse(d);
      return http.request(
        `/api/v1/loan-applications/${pathId(applicationId)}/decision`,
        appResult.extend({ loanId: id.optional() }),
        body,
      );
    },
    disburse: (d: NativeInputs["disburse"]) => {
      const x = nativeInputs.disburse.parse(d);
      return http.request(
        `/api/v1/loans/${pathId(x.loanId)}/disburse`,
        z.object({
          loanId: id,
          status: z.string(),
          disbursementReference: z.string(),
          amount: numeric,
          created: z.boolean(),
        }),
        { disbursementReference: x.reference, idempotencyKey: x.requestKey },
      );
    },
    postBatch: (d: NativeInputs["postBatch"]) =>
      http.request(
        "/api/v1/reconciliations/post-batch",
        z.object({
          reconciliationId: id,
          status: z.string(),
          variance: numeric,
          created: z.boolean().optional(),
        }),
        nativeInputs.postBatch.parse(d),
      ),
    saveProductTerms: (d: NativeInputs["saveProductTerms"]) => {
      const { productId, ...body } = nativeInputs.saveProductTerms.parse(d);
      return http.request(
        `/api/v1/loan-products/${pathId(productId)}/terms`,
        productRow,
        body,
        undefined,
        "PATCH",
      );
    },
    transitionLoan: (d: NativeInputs["transitionLoan"]) => {
      const { loanId, ...body } = nativeInputs.transitionLoan.parse(d);
      return http.request(
        `/api/v1/loans/${pathId(loanId)}/status`,
        z.object({ loanId: id, status: z.string() }),
        body,
      );
    },
    markNotificationRead: (notificationId: string) =>
      http.request(
        `/api/v1/notifications/${pathId(notificationId)}/read`,
        z.object({ id, readAt: z.string() }),
        {},
      ),
  };
}
export type OriginalApi = ReturnType<typeof createNative>;
