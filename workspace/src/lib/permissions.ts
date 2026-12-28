// Which job roles may take which action. This only decides which buttons are shown:
// the backend checks every action again and is the authority.
export type JobRole = "admin" | "manager" | "officer" | "collector" | "accountant";

export const permissions = {
  addClient: ["officer", "manager", "admin"],
  submitKyc: ["officer", "manager", "admin"],
  decideKyc: ["manager", "admin"],
  createApplication: ["officer", "manager", "admin"],
  submitApplication: ["officer", "manager", "admin"],
  decideApplication: ["manager", "admin"],
  payOut: ["accountant", "manager", "admin"],
  recordPayment: ["collector", "officer", "accountant", "manager", "admin"],
  reversePayment: ["accountant", "manager", "admin"],
  submitReconciliation: ["collector", "accountant", "manager", "admin"],
  decideReconciliation: ["accountant", "manager", "admin"],
  applyLateFees: ["accountant", "manager", "admin"],
  writeOff: ["admin"],
  viewFinance: ["accountant", "manager", "admin"],
  administer: ["admin"],
  assessRisk: ["officer", "manager", "admin"],
  manageSecurity: ["officer", "manager", "admin"],
  assignStaff: ["manager", "admin"],
  viewTeam: ["manager", "admin"],
  recordRecovery: ["collector", "accountant", "manager", "admin"],
  requestRefund: ["officer", "accountant", "manager", "admin"],
  decideRefund: ["accountant", "manager", "admin"],
  manageBank: ["accountant", "manager", "admin"],
  sendMessage: ["collector", "officer", "manager", "admin"],
  allBranches: ["accountant", "admin"],
} as const satisfies Record<string, readonly JobRole[]>;

export type Permission = keyof typeof permissions;

export function allowed(roles: readonly string[], action: Permission): boolean {
  return (permissions[action] as readonly string[]).some((role) => roles.includes(role));
}

const labels: Record<JobRole, string> = {
  admin: "Administrator", manager: "Branch manager", officer: "Loan officer", collector: "Collector", accountant: "Accountant",
};
/** The plain-English name of a person's highest job role, or "Staff" when they have none. */
export function roleLabel(roles: readonly string[]): string {
  const order: JobRole[] = ["admin", "manager", "accountant", "officer", "collector"];
  const found = order.find((role) => roles.includes(role));
  return found ? labels[found] : "Staff";
}
/** The layouts an administrator may preview. Previewing never changes what anyone is allowed to do. */
export const previewLayouts: string[] = (["admin", "manager", "accountant", "officer", "collector"] as JobRole[]).map((r) => labels[r]);
/** The layout a person sees: their own assigned role. Only an administrator may preview another role's layout. */
export function viewRole(roles: readonly string[], preview: string | null): string {
  if (roles.includes("admin") && preview && previewLayouts.includes(preview)) return preview;
  return roleLabel(roles);
}
export const jobRoles: { value: JobRole; label: string }[] = (Object.keys(labels) as JobRole[]).map((value) => ({ value, label: labels[value] }));

/** Turns a backend refusal ("CODE: sentence") into the sentence shown to staff. */
export function friendlyError(message: string): string {
  const match = /^[A-Z_]+:\s*(.+)$/s.exec(message);
  return match?.[1] ?? message;
}
