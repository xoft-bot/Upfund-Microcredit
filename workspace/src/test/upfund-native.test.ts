import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createUpfund } from "@/lib/api/upfund/adapter";
import { nativeInputs, loanRow, scheduleRow, reportRow } from "@/lib/api/upfund/native";
import { originalAllowed, parseOriginalInput } from "@/components/workspace/original-forms";
const stamp = "2026-12-27T09:00:00Z";
const respond = (data: unknown) => new Response(JSON.stringify({ ok: true, data }));
function setup(data: unknown) {
  const sent: { path: string; method: string; body: unknown }[] = [];
  const f = vi.fn(async (url: unknown, init?: RequestInit) => {
    const u = new URL(String(url));
    expect(u.origin).toBe("http://127.0.0.1:3100");
    sent.push({
      path: u.pathname,
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return respond(data);
  });
  return {
    ...createUpfund(
      { baseUrl: "http://127.0.0.1:3100", getToken: async () => "synthetic-only" },
      f as typeof fetch,
    ),
    sent,
    f,
  };
}
describe("native original contracts and money availability", () => {
  it("provides native methods behind WorkspaceApi, not only the inspector", () => {
    const h = setup({});
    expect(h.api.original).toBe(h.native);
  });
  it("does not require or invent full debt when original only supplies principal", () => {
    const d = loanRow.parse({
      id: "l",
      clientId: "c",
      branchId: "b",
      status: "active",
      principalAmount: "500000",
      outstandingPrincipal: "300000",
    });
    expect(d.outstandingPrincipal).toBe(300000);
    expect(d).not.toHaveProperty("totalOutstanding");
  });
  it.each([NaN, Infinity, "unknown"])("refuses malformed financial amount %s", (v) => {
    expect(() =>
      loanRow.parse({
        id: "l",
        clientId: "c",
        branchId: "b",
        status: "active",
        principalAmount: 500000,
        outstandingPrincipal: v,
      }),
    ).toThrow();
  });
  it("does not silently turn a missing portfolio total into zero", () => {
    expect(() => reportRow.parse({ summary: { activeLoans: 1 } })).toThrow();
  });
  it("uses the original schedule remaining field without summing components", () => {
    const d = scheduleRow.parse({
      loan: {
        id: "l",
        clientId: "c",
        branchId: "b",
        status: "active",
        principalAmount: 500,
        outstandingPrincipal: 300,
      },
      installments: [
        {
          id: "i",
          dueOn: "2027-01-27",
          principalDue: 100,
          principalPaid: 50,
          interestDue: 10,
          interestPaid: 0,
          penaltyDue: 0,
          penaltyPaid: 0,
          chargeDue: 5,
          chargePaid: 0,
          remainingAmount: 60,
          status: "open",
        },
      ],
    });
    expect(d.installments[0]?.remainingAmount).toBe(60);
    expect(d.installments[0]?.chargeDue).toBe(5);
  });
  it("uses PATCH and annual rate unchanged for original product terms", async () => {
    const productId = "11111111-1111-4111-8111-111111111111",
      h = setup({
        id: productId,
        code: "EX",
        name: "Example",
        currency: "UGX",
        active: true,
        annualRatePercent: 120,
        installments: 2,
        repaymentCycle: "monthly",
        gracePeriodDays: 7,
      });
    await h.native.saveProductTerms({
      productId,
      annualRatePercent: 120,
      installments: 2,
      repaymentCycle: "monthly",
      gracePeriodDays: 7,
    });
    expect(h.sent[0]).toMatchObject({ method: "PATCH", body: { annualRatePercent: 120 } });
    expect(h.sent[0]?.body).not.toHaveProperty("monthlyRate");
  });
  it("validates risk evidence before any HTTP request", async () => {
    const h = setup({});
    await expect(async () =>
      h.native.assessRisk({
        applicationId: "a",
        score: 101,
        riskGrade: "A",
        status: "approved",
        policyVersion: "",
        rationale: "",
      }),
    ).rejects.toBeInstanceOf(z.ZodError);
    expect(h.f).not.toHaveBeenCalled();
  });
  it("refuses a malformed successful batch acknowledgement", async () => {
    const h = setup({});
    await expect(
      h.native.postBatch({
        branchId: "b",
        batchReference: "EX-B",
        expectedAmount: 10,
        recordedAmount: 10,
        submittedAmount: 10,
        paymentIds: ["p"],
        policyVersion: "example",
      }),
    ).rejects.toMatchObject({ code: "NOT_AVAILABLE" });
  });
  it("requires positive increasing PAR windows", () => {
    expect(
      nativeInputs.saveParThresholds.safeParse({ par30Days: 30, par60Days: 20, par90Days: 90 })
        .success,
    ).toBe(false);
    expect(
      nativeInputs.saveParThresholds.safeParse({ par30Days: 30, par60Days: 60, par90Days: 90 })
        .success,
    ).toBe(true);
  });
  it("requires actual guarantor consent", () => {
    expect(
      nativeInputs.addGuarantor.safeParse({
        applicationId: "a",
        fullName: "Example Person",
        phone: "0772000000",
        relationship: "friend",
        consentMethod: "written",
        consentConfirmed: false,
      }).success,
    ).toBe(false);
  });
  it("honours original role-only reversal access for accountants", () => {
    expect(originalAllowed("reversePayment", ["accountant"], [])).toBe(true);
    expect(originalAllowed("reversePayment", ["officer"], [])).toBe(false);
  });
  it("requires returned permissions as well as roles for risk review", () => {
    expect(originalAllowed("assessRisk", ["officer"], [])).toBe(false);
    expect(originalAllowed("assessRisk", ["officer"], ["risk.assess"])).toBe(true);
    expect(originalAllowed("assessRisk", ["accountant"], ["risk.assess"])).toBe(false);
  });
  it("reads native loans in server-sized pages and keeps the server count", async () => {
    const h = setup({
      items: [
        {
          id: "l",
          clientId: "c",
          branchId: "b",
          status: "active",
          principalAmount: 500000,
          outstandingPrincipal: 300000,
        },
      ],
      total: 1001,
      page: 2,
      pageSize: 25,
    });
    const d = await h.native.list("loans", { page: 2 });
    expect(d.total).toBe(1001);
    expect(d.items[0]?.outstandingPrincipal).toBe(300000);
  });
  it("preserves the same payout key over an interrupted retry", async () => {
    const calls: unknown[] = [];
    let lost = true;
    const f = vi.fn(async (_url: unknown, init?: RequestInit) => {
      calls.push(JSON.parse(String(init?.body)));
      if (lost) {
        lost = false;
        throw new TypeError("failed to fetch");
      }
      return respond({
        loanId: "loan-example",
        status: "disbursed",
        disbursementReference: "EX-D",
        amount: 500000,
        created: false,
      });
    });
    const h = createUpfund(
      { baseUrl: "http://127.0.0.1:3100", getToken: async () => "synthetic" },
      f as typeof fetch,
    );
    const d = { loanId: "loan-example", reference: "EX-D", requestKey: "stable-payout-key" };
    await expect(h.native.disburse(d)).rejects.toMatchObject({ code: "NETWORK" });
    await h.native.disburse(d);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual(calls[1]);
  });
  it("keeps an import's rows and its stable key", () => {
    const rows = [{ rowNumber: 2, externalRef: "EX-2", displayName: "Example" }];
    const d = nativeInputs.commitImport.parse({ ...parseOriginalInput("importClients", {}, "stable-import-key", { rows, installments: [], payments: [] }), branchId: "b" });
    expect(d).toEqual({ branchId: "b", rows, requestKey: "stable-import-key" });
  });
  it("records a batch as the total of the payments chosen, and nothing else", () => {
    const d = parseOriginalInput("postBatch", { expectedAmount: "300000", submittedAmount: "290000", batchReference: "B", policyVersion: "v1" }, "key-key-key", { rows: [], installments: [], payments: [{ id: "a", amount: 100000 }, { id: "b", amount: 200000 }] });
    expect(d).toMatchObject({ paymentIds: ["a", "b"], recordedAmount: 300000, submittedAmount: 290000, managerOverride: false });
    expect(d).not.toHaveProperty("decision");
  });
  it("sends a reviewer's approval with the submitted facts unchanged", () => {
    const d = parseOriginalInput("decideBatch", { branchId: "b", batchReference: "B", expectedAmount: "300000", recordedAmount: "300000", submittedAmount: "290000", paymentIds: "a\nb", decision: "approve", decisionReason: "Counted", policyVersion: "v1" }, "key-key-key");
    expect(nativeInputs.postBatch.parse(d)).toMatchObject({ paymentIds: ["a", "b"], recordedAmount: 300000, decision: "approve", managerOverride: true });
  });
  it("refuses reversed accounting dates before sending", () => {
    expect(
      nativeInputs.createPeriod.safeParse({
        label: "Example period",
        dateFrom: "2027-02-01",
        dateTo: "2027-01-01",
      }).success,
    ).toBe(false);
  });
  it("uses DELETE only for ending an original assignment", async () => {
    const h = setup({ id: "assignment-example", unassigned: true });
    await h.native.endAssignment({ assignmentId: "assignment-example" });
    expect(h.sent[0]).toEqual({
      path: "/api/v1/collector-assignments/assignment-example",
      method: "DELETE",
      body: {},
    });
  });
  it("keeps proposed schedule components unchanged for backend validation", () => {
    const d = nativeInputs.proposeRestructure.parse({
      loanId: "l",
      reason: "Synthetic restructure",
      installments: [
        { dueOn: "2027-01-27", principalDue: 300000, interestDue: 25000, penaltyDue: 0 },
      ],
    });
    expect(d.installments[0]?.principalDue).toBe(300000);
    expect(d).not.toHaveProperty("calculatedBalance");
  });
  it("requires real original accounting permission for close controls", () => {
    expect(originalAllowed("closePeriod", ["admin"], [])).toBe(false);
    expect(originalAllowed("closePeriod", ["admin"], ["accounting.period.close"])).toBe(true);
    expect(originalAllowed("closePeriod", ["accountant"], ["accounting.period.close"])).toBe(false);
  });
  it("accepts the original full-length KYC and risk evidence limits", () => {
    expect(nativeInputs.reviewKyc.safeParse({ applicationId: "a", approve: true, verificationMethod: "in-person", evidenceNotes: "x".repeat(2000) }).success).toBe(true);
    expect(nativeInputs.clientKyc.safeParse({ clientId: "c", branchId: "b", status: "pending", verificationMethod: "in-person", evidenceNotes: "x".repeat(4000) }).success).toBe(true);
    expect(nativeInputs.assessRisk.safeParse({ applicationId: "a", score: 80, riskGrade: "A", status: "approved", policyVersion: "EX", rationale: "x".repeat(2001) }).success).toBe(false);
  });

});
