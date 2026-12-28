import { z } from "zod";
import { ApiError, type ApiErrorCode } from "../contract";
import { connectionUrl, type UpfundConnection } from "./config";

const codes: Record<string, ApiErrorCode> = {
  PAYMENT_ALREADY_REVERSED: "ALREADY_REVERSED", IDEMPOTENCY_KEY_REUSE_MISMATCH: "IDEMPOTENCY_CONFLICT",
  REVERSAL_IDEMPOTENCY_KEY_REUSE_MISMATCH: "IDEMPOTENCY_CONFLICT", COLLECTOR_NOT_ASSIGNED: "NOT_ASSIGNED",
  PAYMENT_REVERSAL_RECONCILED: "RECONCILED", LOAN_NOT_PAYABLE: "LOAN_CLOSED", CONFLICT: "STALE_STATE",
  LOAN_BALANCE_GUARD_FAILED: "STALE_STATE", RECONCILIATION_BATCH_STALE: "STALE_STATE", INVALID_STATE_TRANSITION: "INVALID_TRANSITION", SCHEDULE_UPDATE_FAILED: "STALE_STATE", SCHEDULE_RESTORE_FAILED: "STALE_STATE",
};
/** The original's own refusals, in plain words. Anything not listed shows its code only: a provider message may hold private details. */
const sentences: Record<string, string> = {
  FORBIDDEN_SELF_APPROVAL: "You started this application, so someone else must decide it.",
  COLLATERAL_SELF_REVIEW_DENIED: "You recorded this collateral, so another manager must review it.",
  USER_NOT_FOUND: "This sign-in is not linked to an active Upfund account. Ask an Upfund administrator to add it.",
  BRANCH_SCOPE_DENIED: "This record belongs to another branch.", BRANCH_REQUIRED: "Choose a branch first.", PERMISSION_DENIED: "Your Upfund role does not allow this action.",
  COLLECTOR_NOT_ASSIGNED: "You are not assigned to this client, so you cannot record their payment.", LOAN_NOT_PAYABLE: "This loan is not taking payments at its current status.",
  LOAN_NOT_FOUND: "This loan was not found in your branch.", CLIENT_NOT_FOUND: "This client was not found in your branch.", APPLICATION_NOT_FOUND: "This application was not found in your branch.",
  NO_OPEN_REPAYMENT_SCHEDULE: "This loan has no open instalment to pay.", IDEMPOTENCY_KEY_REUSE_MISMATCH: "This form was already used for a different payment. Close it and start again.",
  PAYMENT_ALREADY_REVERSED: "This payment has already been reversed.", PAYMENT_NOT_POSTED: "Only a posted payment can be reversed.",
  PAYMENT_REVERSAL_RECONCILED: "This payment is already in a reconciled batch, so Upfund will not reverse it here.", PAYMENT_REVERSAL_CLOSED_PERIOD: "This payment is in a closed accounting period, so Upfund will not reverse it.",
  KYC_DECISION_REQUIRES_MANAGER: "Officers can submit evidence. A manager or administrator decides.", INVALID_REQUEST: "Upfund did not accept what was entered. Check the form.",
  OFFICER_BRANCH_MISMATCH: "That person works in another branch.", CLIENT_BRANCH_MISMATCH: "That client belongs to another branch.", ASSIGNMENT_END_DATE_BEFORE_START: "The end date is before the assignment started.",
  RESTRUCTURE_BALANCE_CHANGED: "The new schedule must add up to exactly what is still open on the loan: principal, and interest with penalties.", RESTRUCTURE_DATES_INVALID: "Each date must be in the future and later than the one before it.",
  RESTRUCTURE_REQUEST_ALREADY_PENDING: "This loan already has a schedule change waiting for review.", RESTRUCTURE_SELF_REVIEW_DENIED: "Someone other than the person who proposed this must review it.",
  LOAN_NOT_RESTRUCTURABLE: "Only an active, overdue or defaulted loan can be rescheduled.", RESTRUCTURE_ALREADY_DECIDED: "This schedule change has already been decided.",
  SEARCH_QUERY_TOO_SHORT: "Type at least two characters.",
};
const envelope = z.object({ ok: z.boolean(), data: z.unknown().optional(), error: z.object({ code: z.string().optional(), message: z.string().optional() }).optional() });
export class UpfundTransport {
  constructor(private readonly config: UpfundConnection, private readonly fetcher: typeof fetch = fetch, private readonly timeoutMs = 15_000) { connectionUrl(config); }
  async request<T>(path: string, schema: z.ZodType<T>, body?: unknown, signal?: AbortSignal, method?: "PATCH" | "DELETE"): Promise<T> {
    if (!/^\/api\/v1\/[a-z0-9/?=&%_.+-]+$/i.test(path)) throw new ApiError("VALIDATION", "Invalid Upfund API path.");
    const base = connectionUrl(this.config), url = new URL(path, base), session = this.config.signal?.();
    if (url.origin !== base.origin) throw new ApiError("FORBIDDEN", "The request cannot leave the Upfund API.");
    const controller = new AbortController();
    const abort = () => controller.abort();
    const sources = [signal, session].filter((s) => s !== undefined);
    if (sources.some((s) => s.aborted)) throw new DOMException("No longer needed", "AbortError");
    for (const s of sources) s.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, this.timeoutMs);
    const send = (token: string) => {
      // Native browser fetch must not be called with the transport instance as its receiver.
      const fetcher = this.fetcher;
      return fetcher(url, { method: method ?? (body === undefined ? "GET" : "POST"), headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: controller.signal, credentials: "omit", redirect: "error", cache: "no-store" });
    };
    try {
      const token = await this.config.getToken();
      if (sources.some((s) => s.aborted)) throw new DOMException("No longer needed", "AbortError");
      if (!token) throw new ApiError("UNAUTHENTICATED", "Sign in to original Upfund to continue.");
      let response = await send(token);
      if (response.status === 401) {
        // The original checks the token before it does anything, so nothing was saved and one repeat with a fresh token is safe.
        const fresh = await this.config.getToken(true);
        if (fresh) response = await send(fresh);
        if (response.status === 401) this.config.expired?.();
      }
      let parsed: z.infer<typeof envelope>;
      // Reading the body can lose the connection too; only a complete reply that makes no sense is "unexpected".
      const text = await response.text();
      try { parsed = envelope.parse(JSON.parse(text)); } catch {
        throw new ApiError(response.ok ? "NOT_AVAILABLE" : response.status === 401 ? "UNAUTHENTICATED" : response.status === 403 ? "FORBIDDEN" : response.status === 429 ? "RATE_LIMITED" : response.status >= 500 ? "NETWORK" : "UNKNOWN", "Upfund did not return the expected response. No substitute records were loaded.");
      }
      // A reply that arrives after the person changed belongs to nobody on screen.
      if (session?.aborted) throw new DOMException("No longer needed", "AbortError");
      if (!response.ok || !parsed.ok) {
        const nativeCode = (parsed.error?.code ?? "").replace(/:.*$/s, "");
        // The original answers 500 INTERNAL_ERROR both for a fault and for several of its own rules (a stage already passed, a batch
        // whose total does not match). Its writes roll back as one, so this is shown as a refusal, not a lost connection.
        if (response.status === 500 && nativeCode === "INTERNAL_ERROR") throw new ApiError("VALIDATION", method === undefined && body === undefined ? "Upfund could not prepare this. Try again." : "Upfund refused this without giving a reason. Refresh the record and check what was entered.");
        const code = codes[nativeCode] ?? (response.status === 401 ? "UNAUTHENTICATED" : response.status === 403 ? "FORBIDDEN" : response.status === 404 ? "NOT_FOUND" : response.status === 409 ? "STALE_STATE" : response.status === 429 ? "RATE_LIMITED" : response.status >= 500 ? "NETWORK" : "VALIDATION");
        throw new ApiError(code, sentences[nativeCode] ?? (code === "UNAUTHENTICATED" ? "Your Upfund session has ended. Sign in again." : code === "FORBIDDEN" ? "Your Upfund role does not allow this action." : code === "RATE_LIMITED" ? "Upfund is busy: it allows 60 requests a minute from one place. Wait a minute, then try again." : code === "STALE_STATE" ? "The record changed or this stage is no longer allowed. Refresh before retrying." : code === "NETWORK" ? "Upfund is unavailable. Check the connection and retry with the same request key." : `Upfund refused this request (${nativeCode || code}). Nothing was substituted.`));
      }
      const result = schema.safeParse(parsed.data);
      if (!result.success) throw new ApiError("NOT_AVAILABLE", "This Upfund response lacks fields required by this screen. No figures were invented.");
      return result.data;
    } catch (error) {
      if (error instanceof ApiError || (error instanceof DOMException && error.name === "AbortError" && sources.some((s) => s.aborted))) throw error;
      if (sources.some((s) => s.aborted)) throw new DOMException("No longer needed", "AbortError");
      if (controller.signal.aborted) throw new ApiError("TIMEOUT", "No Upfund reply arrived. A money action may have been saved; retry only with its original request key.");
      throw new ApiError("NETWORK", "The Upfund connection was interrupted. No fallback data was loaded.");
    } finally { clearTimeout(timer); for (const s of sources) s.removeEventListener("abort", abort); }
  }
}
