import { beforeEach, describe, expect, it, vi } from "vitest";
import { toApiError, type WorkspaceApi } from "@/lib/api/contract";

// The existing adapter, against a recorded stand-in for the database client: no connection is made.
const calls: { name: string; args: unknown }[] = [];
let reply: { data: unknown; error: { message: string } | null } = { data: null, error: null };
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: async (name: string, args: unknown) => { calls.push({ name, args }); return reply; } } }));
const { cloudApi } = await import("@/lib/api/cloud");
const last = () => calls.at(-1);
beforeEach(() => { calls.length = 0; reply = { data: null, error: null }; });

describe("the existing database adapter is unchanged", () => {
  it("sends every action to the same checked database function with the same inputs", async () => {
    await cloudApi.recordPayment({ loanId: "l", amount: 5, method: "cash", requestKey: "key-12345" }); expect(last()).toEqual({ name: "record_payment", args: { _loan: "l", _amount: 5, _method: "cash", _idempotency_key: "key-12345" } });
    await cloudApi.payOut({ applicationId: "a", method: "cash", reference: "R", requestKey: "key-12345" }); expect(last()).toEqual({ name: "disburse_loan", args: { _application: "a", _method: "cash", _reference: "R", _idempotency_key: "key-12345" } });
    await cloudApi.moveApplication({ id: "a", from: "submitted", to: "under_review" }); expect(last()).toEqual({ name: "transition_application", args: { _id: "a", _expected: "submitted", _to: "under_review", _reason: "" } });
    await cloudApi.createApplication({ clientId: "c", productId: "p", requestedAmount: 9, purpose: "ignored here" }); expect(last()).toEqual({ name: "create_application", args: { _client: "c", _product: "p", _amount: 9 } });
    await cloudApi.reversePayment({ paymentId: "p", reason: "Why", requestKey: "key-12345" }); expect(last()?.name).toBe("reverse_payment");
    await cloudApi.writeOff({ loanId: "l", reason: "Why", requestKey: "key-12345" }); expect(last()?.name).toBe("write_off_loan");
    await cloudApi.submitReconciliation({ date: "2026-01-01", method: "cash", counted: 1, note: "", requestKey: "key-12345" }); expect(last()?.name).toBe("submit_reconciliation");
    await cloudApi.setStaffRoles({ userId: "u", roles: ["officer"] }); expect(last()).toEqual({ name: "set_staff_roles", args: { _user: "u", _roles: ["officer"] } });
  });
  it("passes the database's refusal on with its code and its sentence", async () => {
    reply = { data: null, error: { message: "OVERPAYMENT: Amount is more than the UGX 5,000 still owed" } };
    const error = await cloudApi.recordPayment({ loanId: "l", amount: 5, method: "cash", requestKey: "key-12345" }).then(() => null, toApiError);
    expect([error?.code, error?.message]).toEqual(["OVERPAYMENT", "Amount is more than the UGX 5,000 still owed"]);
  });
  it("says so, and calls nothing, for parts the database does not have", async () => {
    for (const name of ["clientRecord", "loanRecord", "quote", "bank", "corrections", "saveRisk", "recordRecovery", "decideRefund", "assignClients", "sendMessage", "saveBranch", "runJob"] as const satisfies readonly (keyof WorkspaceApi)[]) {
      const error = await (cloudApi[name] as (x: unknown) => Promise<unknown>)({}).then(() => null, toApiError);
      expect(error?.code, name).toBe("NOT_AVAILABLE");
    }
    expect(calls).toEqual([]);
  });
  it("recognises an expired session", () => { expect(toApiError(new Error("JWT expired")).code).toBe("UNAUTHENTICATED"); });
});
