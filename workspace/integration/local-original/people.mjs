// Invented staff for local checks. No address, name or identifier here belongs to a real person or a real Upfund account.
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const accounts = [
  { uid: "local-admin", role: "admin", name: "Ruth Example", branch: "CENTRAL" },
  { uid: "local-manager", role: "manager", name: "Moses Example", branch: "CENTRAL" },
  { uid: "local-manager-two", role: "manager", name: "Agnes Example", branch: "CENTRAL" },
  { uid: "local-officer", role: "officer", name: "Olivia Example", branch: "CENTRAL" },
  { uid: "local-collector", role: "collector", name: "Collins Example", branch: "CENTRAL" },
  { uid: "local-accountant", role: "accountant", name: "Aisha Example", branch: "CENTRAL" },
  { uid: "local-marketing", role: "marketing", name: "Mark Example", branch: "CENTRAL" },
  { uid: "local-east-officer", role: "officer", name: "Eva Example", branch: "EAST" },
  { uid: "local-head-office", role: "admin", name: "Helen Example", branch: null },
].map((p, i) => ({ ...p, id: id(i + 1), email: `${p.uid}@example.test` }));
export default {
  password: "local-check-only",
  // The last account signs in successfully but has no Upfund staff record.
  accounts: [...accounts, { uid: "local-stranger", email: "local-stranger@example.test", name: "Sam Example" }],
  input: {
    approved: true,
    branches: [{ code: "CENTRAL", name: "Example Central" }, { code: "EAST", name: "Example East" }],
    users: accounts.map((p) => ({ id: p.id, firebaseUid: p.uid, email: p.email, displayName: p.name, role: p.role, branchCode: p.branch })),
    loanProducts: [
      { code: "EXAMPLE_MONTHLY", name: "Example monthly loan", currency: "UGX", active: true, annualRatePercent: 60, installments: 3, repaymentCycle: "monthly", gracePeriodDays: 0 },
      { code: "EXAMPLE_FORTNIGHT", name: "Example fortnightly loan", currency: "UGX", active: true, annualRatePercent: 48, installments: 4, repaymentCycle: "biweekly", gracePeriodDays: 0 },
    ],
  },
};
