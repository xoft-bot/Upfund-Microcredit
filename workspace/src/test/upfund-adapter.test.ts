import { describe, expect, it, vi } from "vitest";
import { createUpfund } from "@/lib/api/upfund/adapter";
import { localApiUrl } from "@/lib/api/upfund/config";
import { UpfundTransport } from "@/lib/api/upfund/transport";
import { z } from "zod";

const stamp = "2026-12-27T09:00:00Z";
const client = { id: "client-example", displayName: "Example Borrower", externalRef: "EX-001", branchId: "branch-example", createdAt: stamp };
const application = { id: "application-example", clientId: client.id, clientName: client.displayName, productId: "product-example", productName: "Example product", requestedAmount: 500000, branchId: client.branchId, createdAt: stamp, status: "risk_assessed", createdBy: "officer-example" };
const payment = { id: "payment-example", loanId: "loan-example", clientName: client.displayName, branchId: client.branchId, amount: 125000, status: "posted", paymentMethod: "cash", receiptReference: "EX-R001", recordedBy: "officer-example", createdAt: stamp, principalAmount: 120000, interestAmount: 5000, penaltyAmount: 0 };
function harness(work?: (path: string, input?: Record<string, unknown>) => Response | Promise<Response>) {
  const sent: { path: string; body: Record<string, unknown> | undefined; init: RequestInit | undefined }[] = [];
  const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const parsed = new URL(String(url));
    expect(parsed.origin).toBe("http://127.0.0.1:3100");
    const body = typeof init?.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : undefined;
    sent.push({ path: parsed.pathname + parsed.search, body, init });
    if (parsed.pathname.endsWith("/session")) return response({ userId: "officer-example", role: "officer", branchId: client.branchId });
    return work ? work(parsed.pathname + parsed.search, body) : response(parsed.pathname.endsWith("/kyc") ? { id: application.id, applicationStatus: "kyc_verified", kycStatus: "verified" } : parsed.pathname.endsWith("/risk") ? { id: application.id, applicationStatus: "risk_assessed", riskStatus: "approved" } : parsed.pathname.endsWith("/decision") ? { id: application.id, status: "approved", loanId: "loan-example" } : parsed.pathname.endsWith("/disburse") ? { loanId: "loan-example", status: "disbursed", disbursementReference: "EX-D001", amount: 500000, created: true } : parsed.pathname.endsWith("/post-batch") ? { reconciliationId: "batch-example", status: "matched", variance: 0 } : parsed.pathname.endsWith("/reverse") ? { reversalId: "reversal-example", paymentId: payment.id, created: true } : {});
  });
  return { ...createUpfund({ baseUrl: "http://127.0.0.1:3100", getToken: async () => "synthetic-test-token" }, fetcher as typeof fetch), sent, fetcher };
}
const response = (data: unknown) => new Response(JSON.stringify({ ok: true, data }), { status: 200 });
const refused = (status: number, code: string) => new Response(JSON.stringify({ ok: false, error: { code, message: "private provider details" } }), { status });

describe("original Upfund: local API contract, never database calls", () => {
  it.each(["https://example.com", "http://10.0.0.1:3100", "http://localhost.evil.test:3100", "http://user:secret@localhost:3100", "http://localhost:3100/private", "http://localhost:3100/?key=x"])("refuses unsafe destination %s before fetching", (url) => { expect(() => localApiUrl(url)).toThrow(); });
  it("keeps staff roles from the original session; does not invent admin access", async () => { const h = harness(); expect((await h.api.me()).roles).toEqual(["staff", "officer"]); });
  it("maps the server page count and client identity; absent KYC remains unknown", async () => {
    const h = harness(() => response({ items: [client], total: 1001, page: 2, pageSize: 25 }));
    const p = await h.api.page!("clients", { limit: 25, offset: 25, q: "Example" });
    expect(p.total).toBe(1001); expect(p.rows[0]?.kycStatus).toBe("unknown"); expect(p.amount).toBeNull();
    expect(h.sent[0]?.path).toBe("/api/v1/clients?page=2&pageSize=25&q=Example"); expect(p.counts).toEqual({});
  });
  it("rejects filters the backend cannot apply instead of returning unrelated records", async () => { const h = harness(); await expect(h.api.page!("payments", { limit: 25, clientId: client.id })).rejects.toMatchObject({ code: "NOT_AVAILABLE" }); expect(h.fetcher).not.toHaveBeenCalled(); });
  it("preserves the native approval stage and maps rejected without inventing references", async () => { const h = harness(() => response({ items: [{ ...application, status: "rejected" }], total: 1, page: 1, pageSize: 25 })); const r = (await h.api.page!("applications", { limit: 25 })).rows[0]; expect(r?.status).toBe("declined"); expect(r?.upfundStage).toBe("rejected"); expect(r?.ref).toBe(application.id); });
  it("does not disguise pending payment statuses as posted", async () => { const h = harness(() => response({ items: [{ ...payment, status: "pending_reconciliation" }], total: 1, page: 1, pageSize: 25 })); expect((await h.api.page!("payments", { limit: 25 })).rows[0]?.status).toBe("pending_reconciliation"); });
  it("blocks missing loan totals and overview without invoking another adapter", async () => { const h = harness(); await expect(h.api.loans()).rejects.toMatchObject({ code: "NOT_AVAILABLE" }); await expect(h.api.summary()).rejects.toMatchObject({ code: "NOT_AVAILABLE" }); expect(h.fetcher).not.toHaveBeenCalled(); });
  it("keeps one idempotency key across interrupted payment retries; adapter never retries a write itself", async () => {
    let lost = true; const posted = new Map<string, unknown>();
    const h = harness((_path, input) => { const k = String(input?.['idempotencyKey']); if (!posted.has(k)) posted.set(k, input); if (lost) { lost = false; throw new TypeError("failed to fetch"); } return response({ paymentId: "payment-example", created: false }); });
    const d = { loanId: "loan-example", amount: 125000, method: "cash" as const, requestKey: "retry-key-123" };
    await expect(h.api.recordPayment(d)).rejects.toMatchObject({ code: "NETWORK" }); await h.api.recordPayment(d);
    const calls = h.sent.filter((s) => s.path === "/api/v1/payments"); expect(calls).toHaveLength(2); expect(calls[0]?.body).toEqual(calls[1]?.body); expect(posted.size).toBe(1);
    expect(calls[0]?.body).toEqual({ loanId: "loan-example", amount: 125000, paymentMethod: "cash", idempotencyKey: "retry-key-123", branchId: client.branchId });
  });
  it("passes concurrent requests to the backend without pretending to enforce posting itself", async () => {
    let received = 0; const h = harness(() => ++received === 1 ? response({ paymentId: "payment-example", created: true }) : refused(409, "LOAN_BALANCE_GUARD_FAILED"));
    const d = { loanId: "loan-example", amount: 5000, method: "cash" as const, requestKey: "concurrent-key" };
    const results = await Promise.allSettled([h.api.recordPayment(d), h.api.recordPayment(d)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1); expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "STALE_STATE" } });
  });
  it.each([[401, "UNAUTHENTICATED"], [403, "FORBIDDEN"], [429, "RATE_LIMITED"], [503, "NETWORK"]] as const)("surfaces HTTP %s safely", async (status, expected) => { const h = harness(() => refused(status, "PROVIDER_CODE")); await expect(h.api.notifications()).rejects.toMatchObject({ code: expected }); await expect(h.api.notifications()).rejects.not.toThrow("private provider details"); });
  it("no token means no fetch", async () => { const fetcher = vi.fn(); const h = createUpfund({ baseUrl: "http://localhost:3100", getToken: async () => null }, fetcher); await expect(h.api.me()).rejects.toMatchObject({ code: "UNAUTHENTICATED" }); expect(fetcher).not.toHaveBeenCalled(); });
  it("rejects a success envelope with missing allocation fields", async () => { const h = harness(() => response({ items: [{ id: "p" }], total: 1, page: 1, pageSize: 25 })); await expect(h.api.page!("payments", { limit: 25 })).rejects.toMatchObject({ code: "NOT_AVAILABLE" }); });
  it("sends original KYC, risk and decision evidence as distinct requests", async () => { const h = harness(); await h.native.reviewKyc({ applicationId: application.id, approve: true, verificationMethod: "in-person", evidenceNotes: "Synthetic document reviewed" }); await h.native.assessRisk({ applicationId: application.id, score: 80, riskGrade: "A", status: "approved", policyVersion: "test-policy", rationale: "Synthetic assessment" }); await h.native.decideApplication({ applicationId: application.id, decision: "approve", reason: "Synthetic approval" }); expect(h.sent.map((s) => s.path)).toEqual([`/api/v1/loan-applications/${application.id}/kyc`, `/api/v1/loan-applications/${application.id}/risk`, `/api/v1/loan-applications/${application.id}/decision`]); });
  it("refuses generic approval before original risk assessment", async () => { const h = harness(() => response({ ...application, status: "kyc_verified" })); await expect(h.api.moveApplication({ id: application.id, from: "under_review", to: "approved", reason: "Test" })).rejects.toMatchObject({ code: "NOT_AVAILABLE" }); expect(h.sent).toHaveLength(1); });
  it("maps reversal reason and stable key; prevents a false pending result", async () => { const h = harness(); expect(await h.api.reversePayment({ paymentId: payment.id, reason: "Synthetic correction", requestKey: "reversal-key" })).toEqual({ status: "reversed" }); expect(h.sent.at(-1)?.body).toEqual({ reason: "Synthetic correction", idempotencyKey: "reversal-key", branchId: client.branchId }); });
  it("uses the loan ID for native disbursement, never an application ID", async () => { const h = harness(); await h.native.disburse({ loanId: "loan-example", reference: "EX-D001", requestKey: "disburse-key" }); expect(h.sent[0]?.path).toBe("/api/v1/loans/loan-example/disburse"); await expect(h.api.payOut({ applicationId: application.id, reference: "EX-D001", requestKey: "disburse-key", method: "cash" })).rejects.toMatchObject({ code: "NOT_AVAILABLE" }); });
  it("requires batch evidence and does not map a daily count into a batch", async () => { const h = harness(); await h.native.postBatch({ branchId: client.branchId, batchReference: "EX-B001", expectedAmount: 125000, recordedAmount: 125000, submittedAmount: 125000, paymentIds: [payment.id], policyVersion: "test-policy" }); expect(h.sent[0]?.body?.['paymentIds']).toEqual([payment.id]); await expect(h.api.submitReconciliation({ date: "2026-12-27", method: "cash", counted: 125000, note: "Example", requestKey: "batch-key-123" })).rejects.toMatchObject({ code: "NOT_AVAILABLE" }); });
  it("requests redirect:error so credentials cannot follow a redirect", async () => { const h = harness(); await h.api.me(); expect(h.sent[0]?.init).toMatchObject({ redirect: "error", credentials: "omit", cache: "no-store" }); });
  it("cancels an interrupted read and reports a timeout separately", async () => {
    const f = vi.fn((_url: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => { init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))); }));
    const t = new UpfundTransport({ baseUrl: "http://localhost:3100", getToken: async () => "synthetic-test-token" }, f as typeof fetch, 5);
    await expect(t.request("/api/v1/session", z.unknown())).rejects.toMatchObject({ code: "TIMEOUT" });
  });
  it("does not silently drop contact details unsupported by the original API", async () => { const h = harness(); await expect(h.api.registerClient({ displayName: "Example", externalRef: "EX", location: "Kampala", phone: "", nationalId: "" })).rejects.toMatchObject({ code: "NOT_AVAILABLE" }); expect(h.fetcher).not.toHaveBeenCalled(); });
  it("refuses a malformed successful money-action response", async () => { const h = harness(() => response({})); await expect(h.api.recordPayment({ loanId: "loan-example", amount: 5000, method: "cash", requestKey: "malformed-key" })).rejects.toMatchObject({ code: "NOT_AVAILABLE" }); });
  it("invokes native fetch without binding it to the adapter", async () => {
    const f = vi.fn(async function(this: unknown) { expect(this).toBeUndefined(); return response({}); });
    const t = new UpfundTransport({ baseUrl: "http://localhost:3100", getToken: async () => "synthetic-test-token" }, f as typeof fetch);
    await t.request("/api/v1/session", z.unknown());
  });
});
