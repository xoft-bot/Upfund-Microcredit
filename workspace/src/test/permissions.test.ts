import { describe, expect, it } from "vitest";
import { allowed, friendlyError, roleLabel, viewRole } from "@/lib/permissions";

// The buttons shown must match what the backend allows (the backend is tested separately and is the authority).
describe("who sees which action", () => {
  it("collectors can record payments and count takings, nothing else", () => {
    const roles = ["staff", "collector"];
    expect(allowed(roles, "recordPayment")).toBe(true);
    expect(allowed(roles, "submitReconciliation")).toBe(true);
    for (const a of ["addClient", "createApplication", "decideApplication", "payOut", "reversePayment", "decideReconciliation", "writeOff", "administer", "viewFinance"] as const) expect(allowed(roles, a)).toBe(false);
  });
  it("officers add clients and applications but cannot decide, pay out or reverse", () => {
    const roles = ["staff", "officer"];
    expect(allowed(roles, "addClient")).toBe(true);
    expect(allowed(roles, "createApplication")).toBe(true);
    for (const a of ["decideKyc", "decideApplication", "payOut", "reversePayment", "writeOff"] as const) expect(allowed(roles, a)).toBe(false);
  });
  it("accountants pay out, reverse and reconcile but do not approve applications", () => {
    const roles = ["staff", "accountant"];
    expect(allowed(roles, "payOut")).toBe(true);
    expect(allowed(roles, "reversePayment")).toBe(true);
    expect(allowed(roles, "decideApplication")).toBe(false);
    expect(allowed(roles, "addClient")).toBe(false);
  });
  it("only admins write off loans and administer", () => {
    expect(allowed(["staff", "manager"], "writeOff")).toBe(false);
    expect(allowed(["staff", "manager"], "administer")).toBe(false);
    expect(allowed(["staff", "admin"], "writeOff")).toBe(true);
  });
  it("approved access without a job role allows no action", () => {
    expect(allowed(["staff"], "recordPayment")).toBe(false);
    expect(roleLabel(["staff"])).toBe("Staff");
    expect(roleLabel(["staff", "officer", "manager"])).toBe("Branch manager");
  });
  it("shows the backend's sentence without its code", () => {
    expect(friendlyError("OVERPAYMENT: Amount is more than the UGX 5,000 still owed")).toBe("Amount is more than the UGX 5,000 still owed");
    expect(friendlyError("Network error")).toBe("Network error");
  });
});

// Everyone sees the layout of the role an administrator gave them; only administrators may preview another layout.
describe("which layout a person sees", () => {
  it("staff always see their own assigned role, whatever was saved on the device", () => {
    expect(viewRole(["staff", "officer"], "Administrator")).toBe("Loan officer");
    expect(viewRole(["staff", "collector"], "Accountant")).toBe("Collector");
    expect(viewRole(["staff", "manager"], null)).toBe("Branch manager");
  });
  it("an administrator may preview another layout, and gets their own when nothing valid is chosen", () => {
    expect(viewRole(["staff", "admin"], "Loan officer")).toBe("Loan officer");
    expect(viewRole(["staff", "admin"], null)).toBe("Administrator");
    expect(viewRole(["staff", "admin"], "Owner")).toBe("Administrator");
  });
});
