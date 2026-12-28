// Original Upfund @ c879be5: API mapping only. Never import Cloud, trial, or financial calculations here.
import { z } from "zod";
import { createNative } from "./native";
import { ApiError, type Application, type Client, type ListName, type ListQuery, type ListRows, type Page, type Payment, type WorkspaceApi } from "../contract";
import { hostConfig, upfundConnection, type UpfundConnection } from "./config";
import { UpfundTransport } from "./transport";
import { writeUpfundOverdueText } from "./overdue-text";
import { applicationRow, clientRow, id, loose, moneyInput, paged, paymentRow, requestKey, sessionRow, text } from "./schemas";

export const upfundBaseline = "c879be5b7c4bf8f065239140746281863d02b478";
export const upfundUnavailable: Record<string, string> = {
  summary: "The original reports do not supply this overview's interest, monthly trend, ageing and due-week figures.",
  loans: "The loan list only supplies principal, not total debt, next due, interest, penalties or days overdue.",
  products: "Original products lack this screen's amount limits and fee terms. Its annual rate is not a confirmed monthly product rate.",
  reconciliations: "Original reconciliation batches do not match daily cash counts. Use the native batch workflow in the integration handoff.",
  statement: "Original loan detail payment rows lack allocations and statement balances. The native schedule is available separately.",
  calendar: "Original Upfund has per-loan schedules, not a paged cross-loan calendar feed.",
  submitKyc: "KYC is reviewed per application, with a verification method and evidence; it is not a client upload action.",
  decideKyc: "Use original application KYC review with evidence; a client-level approve button is not equivalent.",
  saveRisk: "Original risk review requires grade, policy version, status and rationale. Income fields alone are not equivalent.",
  payOut: "Original disbursement uses a loan ID, not an application ID. Use the native disbursement workflow.",
  submitReconciliation: "Original posting requires explicit payment IDs, expected, recorded and submitted amounts and a policy version.",
  decideReconciliation: "A daily count decision cannot be translated safely into original batch posting.",
};
function missing(name: string): never { throw new ApiError("NOT_AVAILABLE", upfundUnavailable[name] ?? `${name} is not connected to original Upfund. No trial results were substituted.`); }
function client(r: z.infer<typeof clientRow>): Client {
  return { ...r, location: "", phone: null, nationalId: null, kycStatus: "unknown", kycDocumentType: null, kycDocumentRef: null, kycSubmittedBy: null, kycNote: null,
    branchName: null, officerId: null, collectorId: null };
}
function application(r: z.infer<typeof applicationRow>): Application {
  const status: Application["status"] = r.status === "rejected" ? "declined" : ["kyc_verified", "risk_assessed"].includes(r.status) ? "under_review" : r.status as Application["status"];
  return { id: r.id, ref: r.id, clientId: r.clientId, clientName: r.clientName, clientKyc: "Not provided", productName: r.productName, requestedAmount: r.requestedAmount,
    status, upfundStage: r.status, createdAt: r.createdAt, createdBy: r.createdBy ?? null, decidedBy: r.approvedBy ?? null, decisionReason: null, purpose: null, riskScore: null };
}
function payment(r: z.infer<typeof paymentRow>): Payment {
  return { id: r.id, ref: r.receiptReference ?? r.id, loanId: r.loanId, loanRef: r.loanId, clientName: r.clientName, amount: r.amount, method: r.paymentMethod,
    status: r.status, principal: r.principalAmount, interest: r.interestAmount, penalty: r.penaltyAmount, recordedAt: r.createdAt, recordedBy: r.recordedBy, reconciliationId: null };
}
const paths: Record<ListName, string> = { clients: "clients", applications: "loan-applications", loans: "loans", payments: "payments" };

export function createUpfund(config: UpfundConnection, fetcher: typeof fetch = fetch, timeoutMs?: number) {
  const http = new UpfundTransport(config, fetcher, timeoutMs);
  const me = async () => {
    const r = await http.request("/api/v1/session", sessionRow);
    if (!["admin", "manager", "officer", "collector", "accountant", "marketing", "client"].includes(r.role)) throw new ApiError("FORBIDDEN", "This Upfund role has no workspace here.");
    home = r.branchId;
    // Clients and marketing keep their original access, but are never treated as staff.
    return { userId: r.userId, email: "", name: "Upfund staff", roles: ["marketing", "client"].includes(r.role) ? [r.role] : ["staff", r.role], branchId: r.branchId, permissions: r.permissions ?? [], clientId: r.clientId ?? null };
  };
  // One session read is enough for a visit: a new person gets a new connection, and the original checks the branch on every request.
  let home: string | null | undefined;
  const branch = async () => { const b = native.scope.branchId ?? (home === undefined ? (await me()).branchId : home); if (!b) throw new ApiError("VALIDATION", "Choose a branch in the menu first."); return b; };
  async function page<K extends ListName>(name: K, q: ListQuery, signal?: AbortSignal): Promise<Page<ListRows[K]>> {
    if (name === "loans") missing("loans");
    for (const key of ["clientId", "assignedTo", "dueBy", "minDays", "maxDays", "uncounted", "method"] as const) if (q[key] !== undefined && q[key] !== "" && q[key] !== false) missing(`filter ${key}`);
    if (q.sort === "due" || q.sort === "owed") missing("due sorting");
    if (name !== "applications" && (q.from || q.to || q.product)) missing("date or product filters on this list");
    const limit = Math.min(100, Math.max(1, Math.floor(q.limit))), offset = q.offset ?? 0;
    if (!Number.isInteger(offset) || offset < 0 || offset % limit) throw new ApiError("VALIDATION", "Use an aligned Upfund page offset.");
    const qs = new URLSearchParams({ page: String(offset / limit + 1), pageSize: String(limit) });
    if (q.q) qs.set("q", q.q.slice(0, 100));
    const status = q.status;
    if (status) {
      if (name === "clients") missing("client KYC status filtering");
      if (name === "applications") {
        const native = ({ waiting: "in_review", under_review: "in_review", declined: "rejected" } as Record<string, string>)[status] ?? status;
        if (!["draft", "in_review", "approved", "rejected"].includes(native)) missing(`application status ${status}`);
        qs.set("queue", native);
      } else qs.set("status", status);
    }
    for (const k of ["from", "to", "product"] as const) if (q[k]) qs.set(k, q[k]!);
    if (q.id) {
      if (name === "payments") missing("payment detail lookup");
      if (q.q || status || offset || q.product || q.from || q.to) missing("combined detail filters");
      const path = `/api/v1/${paths[name]}/${encodeURIComponent(id.parse(q.id))}`;
      const row = name === "clients" ? client(await http.request(path, clientRow, undefined, signal)) : application(await http.request(path, applicationRow, undefined, signal));
      return { rows: [row] as ListRows[K][], total: 1, amount: null, counts: {}, unavailableFields: ["amount", "counts"] };
    }
    const path = `/api/v1/${paths[name]}?${qs}`;
    const result = name === "clients" ? await http.request(path, paged(clientRow), undefined, signal) : name === "applications" ? await http.request(path, paged(applicationRow), undefined, signal) : await http.request(path, paged(paymentRow), undefined, signal);
    if (result.page !== offset / limit + 1 || result.pageSize !== limit) throw new ApiError("NOT_AVAILABLE", "Upfund returned a different page. The list cannot be presented as complete.");
    const rows = result.items.map((r) => name === "clients" ? client(clientRow.parse(r)) : name === "applications" ? application(applicationRow.parse(r)) : payment(paymentRow.parse(r)));
    // Page amounts/counts are NOT returned by the original API. Never total a page and pretend it is the whole portfolio.
    return { rows: rows as ListRows[K][], total: result.total, amount: null, counts: {}, unavailableFields: ["amount", "counts"] };
  }
  const all = async <K extends ListName>(name: K): Promise<ListRows[K][]> => {
    const rows: ListRows[K][] = [];
    for (;;) { const p = await page(name, { limit: 100, offset: rows.length }); rows.push(...p.rows); if (rows.length >= p.total) return rows; if (!p.rows.length) throw new ApiError("NOT_AVAILABLE", "Upfund returned an incomplete list."); }
  };
  const notifications = async () => (await http.request("/api/v1/notifications", z.object({ items: z.array(z.object({ id, title: z.string(), body: z.string(), href: z.string().nullable(), createdAt: z.string(), readAt: z.string().nullable() })) }))).items.map((n) => ({ id: n.id, title: n.title, body: n.body,
    // Original links may use a different app structure. Only known Credit Compass paths are links here.
    link: /^\/(clients|loans|applications)\/[a-z0-9-]+$/i.test(n.href ?? "") ? n.href! : "/notifications", createdAt: n.createdAt, read: n.readAt !== null }));
  const methods: Partial<WorkspaceApi> = {
    kind: "upfund", me, page, clients: () => all("clients"), applications: () => all("applications"), payments: () => all("payments"), notifications,
    registerClient: async (d) => {
      const input = z.object({ displayName: z.string().trim().min(1).max(160), externalRef: z.string().trim().min(1).max(128) }).parse(d);
      if (d.location || d.phone || d.nationalId) missing("saving client location, phone or national ID");
      return http.request("/api/v1/clients", loose, { ...input, branchId: await branch() });
    },
    createApplication: async (d) => {
      if (d.purpose) missing("application purpose");
      const input = z.object({ clientId: id, productId: id, requestedAmount: moneyInput }).parse(d);
      return http.request("/api/v1/loan-applications", loose, { ...input, branchId: await branch() });
    },
    moveApplication: async (d) => {
      const r = await http.request(`/api/v1/loan-applications/${encodeURIComponent(id.parse(d.id))}`, applicationRow);
      if (application(r).status !== d.from) throw new ApiError("STALE_STATE", "The application stage has changed. Refresh before retrying.");
      if (d.from === "draft" && d.to === "submitted") return http.request(`/api/v1/loan-applications/${encodeURIComponent(d.id)}/submit`, loose, {});
      if (r.status === "risk_assessed" && ["approved", "declined"].includes(d.to)) return native.decideApplication({ applicationId: d.id, decision: d.to === "approved" ? "approve" : "reject", reason: d.reason ?? "" });
      missing("application transition: original KYC and risk evidence are required as separate steps");
    },
    recordPayment: async (d) => {
      const input = z.object({ loanId: id, amount: moneyInput, method: z.enum(["cash", "mobile_money"]), requestKey }).parse(d);
      return http.request("/api/v1/payments", z.object({ paymentId: id, created: z.boolean() }).passthrough(), { loanId: input.loanId, amount: input.amount, paymentMethod: input.method, idempotencyKey: input.requestKey, branchId: await branch() });
    },
    reversePayment: async (d) => {
      const input = z.object({ paymentId: id, reason: z.string().trim().min(3).max(1000), requestKey }).parse(d);
      await http.request(`/api/v1/payments/${encodeURIComponent(input.paymentId)}/reverse`, z.object({ reversalId: id, paymentId: id, created: z.boolean() }).passthrough(), { reason: input.reason, idempotencyKey: input.requestKey, branchId: await branch() });
      return { status: "reversed" };
    },
    overdueText: (figures) => { const host = hostConfig(); return writeUpfundOverdueText(host.status === "ready" ? host.summaryUrl : null, config, figures); },
    markNotificationsRead: () => http.request("/api/v1/notifications/read-all", loose, {}),
  };
  const native = createNative(http, branch);
  methods.original = native;
  const api = new Proxy(methods as WorkspaceApi, { get(target, key) {
    if (key === "then") return undefined;
    const value = Reflect.get(target, key);
    return value ?? (async () => missing(String(key)));
  } });
  return { api, native };
}
// Lazy configuration: importing the gateway never reads browser storage or creates a connection.
let current: { config: UpfundConnection; integration: ReturnType<typeof createUpfund> } | undefined;
export function upfund() {
  const config = upfundConnection();
  if (!current || current.config !== config) current = { config, integration: createUpfund(config) };
  return current.integration;
}
