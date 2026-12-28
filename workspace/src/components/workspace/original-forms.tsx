// Every change the real workspace can ask original Upfund to make. A form sends the original's own fields to the original's own address;
// the original decides. Nothing here converts a rate, splits a payment or works out a balance.
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { z } from "zod";
import { ApiError, newRequestKey, originalApi, toApiError, type Me } from "@/lib/workspace";
import { nativeInputs, type OriginalApi } from "@/lib/api/upfund/native";
import { readClientCsv, type ClientCsvRow } from "@/lib/api/upfund/client-csv";
import { AmountInput, Field } from "./inputs";
import { Picker, type PickOption } from "./lists";
import { Modal, dateLabel, kampalaToday, money } from "./ui";

export type OriginalAction =
  | "createAccount" | "updateAccount" | "createPeriod" | "closePeriod" | "proposeRestructure" | "decideRestructure" | "createAssignment" | "updateAssignment" | "endAssignment"
  | "importClients" | "clientKyc" | "saveParThresholds" | "addGuarantor" | "addCollateral" | "reviewCollateral" | "registerClient" | "createApplication" | "submitApplication"
  | "reviewKyc" | "assessRisk" | "decideApplication" | "disburse" | "recordPayment" | "reversePayment" | "postBatch" | "decideBatch" | "saveProductTerms" | "transitionLoan";
type Option = string | readonly [value: string, label: string];
interface FormField {
  key: string; label: string; max?: number; optional?: boolean; hint?: string;
  type?: "amount" | "number" | "area" | "date" | "phone" | "check" | "client" | "loan" | "product" | "staff" | "unassigned" | "csv" | "schedule" | "payments";
  /** Shown, and then required, only while this holds. */
  when?: (fields: Record<string, string>) => boolean;
  options?: readonly Option[] | ((me: Me, initial: Record<string, string>) => readonly Option[]);
}
interface FormRule { title: string; confirm?: string; fields: FormField[]; permission?: string; roles?: string[]; money?: boolean; note?: string }

const decide: Option[] = [["approve", "Approve"], ["reject", "Reject"]];
// The four checks the original's own identity form offers.
const checks: Option[] = [["national_id_check", "National ID check"], ["site_visit", "Site visit"], ["employer_reference", "Employer reference"], ["document_review", "Document review"]];
const accountFields: FormField[] = [
  { key: "name", label: "Account name", max: 120 },
  { key: "category", label: "Category", options: ["asset", "liability", "equity", "income", "expense", "unclassified"] },
  { key: "normalSide", label: "Normal side", options: ["debit", "credit"] },
];
/** Which status a loan may move to next. Copied from the original's own table (server/src/services/state-machines.ts); the original checks it again. */
export const nextLoanStatus: Record<string, readonly string[]> = { disbursed: ["active", "overdue"], active: ["overdue", "completed"], overdue: ["active", "defaulted", "completed"], defaulted: ["written_off", "active"], written_off: ["completed"] };
export const payable = new Set(["disbursed", "active", "overdue", "defaulted"]);

export const originalForms: Record<OriginalAction, FormRule> = {
  createAccount: { title: "New account", roles: ["admin"], permission: "accounting.chart.manage", fields: [{ key: "code", label: "Account code", max: 64 }, ...accountFields] },
  updateAccount: { title: "Edit account", confirm: "Save", roles: ["admin"], permission: "accounting.chart.manage", fields: [...accountFields, { key: "active", label: "In use", options: [["true", "Yes"], ["false", "No"]] }] },
  createPeriod: { title: "New period", roles: ["admin"], permission: "accounting.period.close", fields: [{ key: "label", label: "Period name", max: 80 }, { key: "dateFrom", label: "From", type: "date" }, { key: "dateTo", label: "To", type: "date" }] },
  closePeriod: { title: "Close period", roles: ["admin"], permission: "accounting.period.close", note: "Once a period is closed, Upfund refuses new postings and reversals inside it.", fields: [{ key: "reason", label: "Reason", max: 500 }] },
  proposeRestructure: { title: "Change schedule", confirm: "Send for review", roles: ["admin", "manager", "officer"], permission: "loans.restructure", note: "Start from what is still open and move it. The totals must stay the same, and someone else must approve it.", fields: [{ key: "installments", label: "New instalments", type: "schedule" }, { key: "reason", label: "Reason", max: 1000 }] },
  decideRestructure: { title: "Review schedule change", confirm: "Save decision", roles: ["admin", "manager"], permission: "loans.restructure.review", fields: [{ key: "decision", label: "Decision", options: decide }, { key: "reason", label: "Reason", max: 500 }] },
  createAssignment: { title: "Assign client", confirm: "Assign", roles: ["admin", "manager"], fields: [{ key: "clientId", label: "Client", type: "unassigned" }, { key: "officerId", label: "Officer or collector", type: "staff" }, { key: "routeCode", label: "Route", max: 80 }, { key: "effectiveFrom", label: "Starts (optional)", type: "date", optional: true }] },
  updateAssignment: { title: "Edit route", confirm: "Save", roles: ["admin", "manager"], fields: [{ key: "routeCode", label: "Route", max: 80 }] },
  endAssignment: { title: "End assignment", roles: ["admin", "manager"], fields: [{ key: "effectiveTo", label: "Last day (optional)", type: "date", optional: true, hint: "Leave empty to end it now. One that started today can end today at the earliest." }] },
  importClients: { title: "Import clients", confirm: "Import", roles: ["admin", "manager", "officer"], permission: "clients.import", money: true, fields: [{ key: "rows", label: "Client file", type: "csv" }] },
  clientKyc: { title: "Identity evidence", confirm: "Save", roles: ["admin", "manager", "officer"], fields: [
    { key: "verificationMethod", label: "Checked by", options: checks }, { key: "evidenceNotes", label: "What was seen", type: "area", max: 4000 },
    // An officer sends evidence for review; only a manager or administrator decides.
    { key: "status", label: "Outcome", options: (me) => (me.roles.some((r) => r === "admin" || r === "manager") ? [["verified", "Verified"], ["rejected", "Rejected"], ["pending", "Needs more"]] : [["pending", "Send for review"]]) },
  ] },
  saveParThresholds: { title: "Edit PAR windows", confirm: "Save", roles: ["admin"], fields: [{ key: "par30Days", label: "First window (days)", type: "number" }, { key: "par60Days", label: "Second window (days)", type: "number" }, { key: "par90Days", label: "Third window (days)", type: "number" }] },
  addGuarantor: { title: "Add guarantor", permission: "applications.security.write", roles: ["admin", "manager", "officer"], fields: [{ key: "fullName", label: "Full name", max: 160 }, { key: "phone", label: "Phone", max: 32, type: "phone" }, { key: "relationship", label: "Relationship", max: 80 }, { key: "consentMethod", label: "How consent was given", max: 80 }, { key: "consentConfirmed", label: "They agreed to stand as guarantor", type: "check" }] },
  addCollateral: { title: "Add collateral", permission: "applications.security.write", roles: ["admin", "manager", "officer"], fields: [{ key: "assetType", label: "Type", max: 80 }, { key: "description", label: "Description", max: 1000 }, { key: "estimatedValue", label: "Estimated value (UGX)", type: "amount" }, { key: "valuationDate", label: "Valued on (optional)", type: "date", optional: true }] },
  reviewCollateral: { title: "Review", confirm: "Save decision", permission: "applications.review", roles: ["admin", "manager"], fields: [{ key: "status", label: "Outcome", options: [["verified", "Accept"], ["rejected", "Reject"]] }, { key: "reason", label: "Reason", max: 500 }] },
  registerClient: { title: "New client", confirm: "Add client", permission: "clients.create", note: "Upfund keeps a client's name and reference. It has no field for phone, ID number or location.", fields: [{ key: "displayName", label: "Full name", max: 160 }, { key: "externalRef", label: "Client reference", max: 128 }] },
  createApplication: { title: "New application", confirm: "Save draft", permission: "applications.create", fields: [{ key: "clientId", label: "Client", type: "client" }, { key: "productId", label: "Loan product", type: "product" }, { key: "requestedAmount", label: "Amount (UGX)", type: "amount" }] },
  submitApplication: { title: "Submit", permission: "applications.submit", note: "Guarantors and collateral can no longer be added once it is submitted.", fields: [] },
  reviewKyc: { title: "Identity check", confirm: "Save", permission: "kyc.review", roles: ["admin", "manager", "officer"], note: "A rejected check ends the application.", fields: [{ key: "verificationMethod", label: "Checked by", options: checks }, { key: "evidenceNotes", label: "What was seen", max: 2000, type: "area" }, { key: "approve", label: "Outcome", options: [["verified", "Verified"], ["rejected", "Rejected"]] }] },
  assessRisk: { title: "Risk assessment", confirm: "Save", permission: "risk.assess", roles: ["admin", "manager", "officer"], note: "A declined assessment ends the application.", fields: [{ key: "score", label: "Score (0 to 100)", type: "number" }, { key: "riskGrade", label: "Grade", max: 20 }, { key: "policyVersion", label: "Policy version", max: 64 }, { key: "rationale", label: "Reasons", max: 2000, type: "area" }, { key: "status", label: "Outcome", options: [["approved", "Acceptable risk"], ["declined", "Declined"]] }] },
  decideApplication: { title: "Decide", confirm: "Save decision", permission: "loans.approve", fields: [{ key: "decision", label: "Decision", options: decide }, { key: "reason", label: "Reason", max: 500, type: "area" }] },
  disburse: { title: "Pay out", permission: "loans.disburse", money: true, fields: [{ key: "reference", label: "Payout reference", max: 128 }] },
  recordPayment: { title: "Record payment", roles: ["admin", "manager", "officer", "collector"], money: true, fields: [{ key: "loanId", label: "Loan", type: "loan" }, { key: "amount", label: "Amount received (UGX)", type: "amount" }, { key: "method", label: "Method", options: [["cash", "Cash"], ["mobile_money", "Mobile money"]] }, { key: "receiptReference", label: "Receipt number (optional)", max: 128, optional: true, hint: "Leave empty and Upfund gives it one." }] },
  reversePayment: { title: "Reverse payment", confirm: "Reverse", roles: ["admin", "manager", "accountant"], money: true, note: "Upfund puts the loan back to where it was and keeps both entries.", fields: [{ key: "reason", label: "Reason", max: 1000, type: "area" }] },
  postBatch: { title: "New batch", confirm: "Submit batch", roles: ["admin", "manager"], money: true, note: "If the three amounts agree, Upfund posts the batch at once. If not, another manager must review it.", fields: [{ key: "paymentIds", label: "Payments", type: "payments" }, { key: "expectedAmount", label: "Expected (UGX)", type: "amount" }, { key: "submittedAmount", label: "Handed in (UGX)", type: "amount" }, { key: "batchReference", label: "Batch reference", max: 128 }, { key: "policyVersion", label: "Allocation policy", max: 64, hint: "The version set up in Upfund for this branch." }] },
  decideBatch: { title: "Review batch", confirm: "Save decision", roles: ["admin", "manager"], money: true, note: "Approving posts the batch with its difference.", fields: [{ key: "decision", label: "Decision", options: decide }, { key: "decisionReason", label: "Reason", max: 500 }, { key: "policyVersion", label: "Allocation policy", max: 64 }] },
  saveProductTerms: { title: "Edit terms", confirm: "Save", roles: ["admin"], note: "New terms apply to loans paid out from now on.", fields: [{ key: "annualRatePercent", label: "Yearly rate (%)", type: "number" }, { key: "installments", label: "Instalments", type: "number" }, { key: "repaymentCycle", label: "Paid", options: [["monthly", "Every month"], ["biweekly", "Every two weeks"]] }, { key: "gracePeriodDays", label: "Grace days", type: "number" }] },
  transitionLoan: { title: "Change status", permission: "loans.transition", roles: ["admin", "manager"], note: "A write-off posts the outstanding principal to the selected accounting account. Completion requires all instalments to be paid.", fields: [{ key: "status", label: "New status", options: (_me, initial) => nextLoanStatus[initial["current"] ?? ""] ?? [] }, { key: "reason", label: "Reason", max: 500 }, { key: "writeOffAccountCode", label: "Approved loss or allowance account code", max: 64, when: (f) => f["status"] === "written_off", hint: "From Accounting, for example credit.loss.writeoff. Ask your accountant which one." }] },
};
export function originalAllowed(action: OriginalAction, roles: string[], permissions: string[]) {
  const rule = originalForms[action];
  return (!rule.roles || rule.roles.some((r) => roles.includes(r))) && (!rule.permission || permissions.includes(rule.permission));
}

/** What a schedule row or a chosen payment looks like while it is being edited. */
export interface DraftInstalment { dueOn: string; principalDue: string; interestDue: string; penaltyDue: string }
interface Extra { rows: ClientCsvRow[]; installments: DraftInstalment[]; payments: { id: string; amount: number }[] }
const noExtra: Extra = { rows: [], installments: [], payments: [] };
const whole = (value: string) => (/^\d+$/.test(value) ? Number(value) : value === "" ? 0 : NaN);

/** Turns what was typed into the original's fields. Only text becomes numbers; no figure is worked out except the total of the payments ticked, which the original checks. */
export function parseOriginalInput(action: OriginalAction, raw: Record<string, string>, requestKey: string, extra: Extra = noExtra) {
  const d: Record<string, unknown> = { ...raw, requestKey };
  for (const f of originalForms[action].fields) {
    if (f.type === "amount" || f.type === "number") d[f.key] = raw[f.key]?.trim() ? Number(raw[f.key]) : undefined;
    if (f.optional && !raw[f.key]?.trim()) delete d[f.key];
  }
  if (action === "transitionLoan") {
    if (raw["status"] !== "written_off") delete d["writeOffAccountCode"];
    else if (!raw["writeOffAccountCode"]?.trim()) throw new ApiError("VALIDATION", "Enter the approved loss or allowance account code.");
  }
  if (action === "updateAccount") d["active"] = raw["active"] === "true";
  if (action === "addGuarantor") d["consentConfirmed"] = raw["consentConfirmed"] === "true";
  if (action === "addCollateral") d["currency"] = "UGX";
  if (action === "reviewKyc") d["approve"] = raw["approve"] === "verified";
  if (action === "importClients") d["rows"] = extra.rows;
  if (action === "proposeRestructure") d["installments"] = extra.installments.map((r) => ({ dueOn: r.dueOn, principalDue: whole(r.principalDue), interestDue: whole(r.interestDue), penaltyDue: whole(r.penaltyDue) }));
  if (action === "postBatch") { d["paymentIds"] = extra.payments.map((p) => p.id); d["recordedAmount"] = extra.payments.reduce((sum, p) => sum + p.amount, 0); d["managerOverride"] = false; }
  if (action === "decideBatch") {
    for (const key of ["expectedAmount", "recordedAmount", "submittedAmount"]) d[key] = Number(raw[key]);
    d["paymentIds"] = (raw["paymentIds"] ?? "").split("\n").filter(Boolean); d["managerOverride"] = raw["decision"] === "approve";
  }
  return d;
}
async function submit(action: OriginalAction, d: Record<string, unknown>, api: OriginalApi, branchId: string | null): Promise<unknown> {
  const branch = async () => { const b = (typeof d["branchId"] === "string" && d["branchId"]) || api.scope.branchId || branchId; if (!b) throw new ApiError("VALIDATION", "Choose a branch in the menu first."); return { ...d, branchId: b }; };
  switch (action) {
    case "registerClient": return api.createClient(nativeInputs.createClient.parse(await branch()));
    case "createApplication": return api.createApplication(nativeInputs.createApplication.parse(await branch()));
    case "recordPayment": return api.recordPayment(nativeInputs.recordPayment.parse(await branch()));
    case "reversePayment": return api.reversePayment(nativeInputs.reversePayment.parse(await branch()));
    case "submitApplication": return api.submitApplication(String(d["applicationId"] ?? ""));
    case "createAccount": return api.createAccount(nativeInputs.createAccount.parse(d));
    case "updateAccount": return api.updateAccount(nativeInputs.updateAccount.parse(d));
    case "createPeriod": return api.createPeriod(nativeInputs.createPeriod.parse(d));
    case "closePeriod": return api.closePeriod(nativeInputs.closePeriod.parse(d));
    case "proposeRestructure": return api.proposeRestructure(nativeInputs.proposeRestructure.parse(d));
    case "decideRestructure": return api.decideRestructure(nativeInputs.decideRestructure.parse(d));
    case "createAssignment": return api.createAssignment(nativeInputs.createAssignment.parse(await branch()));
    case "updateAssignment": return api.updateAssignment(nativeInputs.updateAssignment.parse(d));
    case "endAssignment": return api.endAssignment(nativeInputs.endAssignment.parse(d));
    case "importClients": return api.commitImport(nativeInputs.commitImport.parse(await branch()));
    case "clientKyc": return api.clientKyc(nativeInputs.clientKyc.parse(await branch()));
    case "saveParThresholds": return api.saveParThresholds(nativeInputs.saveParThresholds.parse(d));
    case "addGuarantor": return api.addGuarantor(nativeInputs.addGuarantor.parse(d));
    case "addCollateral": return api.addCollateral(nativeInputs.addCollateral.parse(d));
    case "reviewCollateral": return api.reviewCollateral(nativeInputs.reviewCollateral.parse(d));
    case "reviewKyc": return api.reviewKyc(nativeInputs.reviewKyc.parse(d));
    case "assessRisk": return api.assessRisk(nativeInputs.assessRisk.parse(d));
    case "decideApplication": return api.decideApplication(nativeInputs.decideApplication.parse(d));
    case "disburse": return api.disburse(nativeInputs.disburse.parse(d));
    case "postBatch": case "decideBatch": return api.postBatch(nativeInputs.postBatch.parse(await branch()));
    case "saveProductTerms": return api.saveProductTerms(nativeInputs.saveProductTerms.parse(d));
    case "transitionLoan": return api.transitionLoan(nativeInputs.transitionLoan.parse(d));
  }
}

/** The original pays out under one fixed key per loan. Using the same one here means the two apps can never pay a loan out twice. */
export const keyFor = (action: OriginalAction, initial: Record<string, string>) => (action === "disburse" && initial["loanId"] ? `disburse-${initial["loanId"]}` : newRequestKey());

// ---------------------------------------------------------------- Choosing from Upfund's own lists
const found = (name: "clients" | "loans") => (q: string) => ({ queryKey: ["original", "pick", name, q], retry: false, queryFn: async () => { const r = await (await originalApi()).list(name, { q, pageSize: 20 }); return { rows: r.items, total: r.total }; } });
function Choose({ field, value, onChange, chosen }: { field: FormField; value: string; onChange: (id: string) => void; chosen: string | undefined }) {
  const products = useQuery({ queryKey: ["original", "portal"], queryFn: async () => (await originalApi()).portal(), enabled: field.type === "product", staleTime: 60_000, retry: false });
  const people = useQuery({ queryKey: ["original", "assignments"], queryFn: async () => (await originalApi()).assignments(), enabled: field.type === "staff" || field.type === "unassigned", staleTime: 15_000, retry: false });
  const common = { label: field.label, value, onChange: (id: string) => onChange(id), required: true, chosen };
  if (field.type === "client") return <Picker {...common} placeholder="Search by name or reference" search={found("clients")} toOption={(c: { id: string; displayName: string; externalRef: string }) => ({ id: c.id, label: c.displayName, sub: c.externalRef })} />;
  if (field.type === "loan") return <Picker {...common} placeholder="Search by client name or reference" search={found("loans")} toOption={(l: { id: string; clientName?: string; clientExternalRef?: string; outstandingPrincipal: number; status: string }) => ({ id: l.id, label: l.clientName ?? l.id, sub: `${l.clientExternalRef ?? ""} · ${money(l.outstandingPrincipal)} principal left · ${l.status.replaceAll("_", " ")}` })} />;
  const options: PickOption[] | undefined = field.type === "product" ? products.data?.products.filter((p) => p.active).map((p) => ({ id: p.id, label: p.name, sub: `${p.installments} instalments · ${p.repaymentCycle === "monthly" ? "monthly" : "every two weeks"}` }))
    : field.type === "staff" ? people.data?.collectors.map((p) => ({ id: String(p["officerId"]), label: String(p["officerName"]), sub: String(p["role"]) }))
      : people.data?.unassignedClients.map((p) => ({ id: String(p["clientId"]), label: String(p["clientName"]) }));
  const failed = field.type === "product" ? products.isError : people.isError;
  return <><Picker {...common} placeholder={options ? "Choose" : failed ? "Could not be loaded" : "Loading…"} options={options ?? []} />{failed && <button type="button" className="text-link" onClick={() => void (field.type === "product" ? products : people).refetch()}>Try again</button>}</>;
}

// ---------------------------------------------------------------- The three larger fields
function CsvField({ rows, onRows, branchId }: { rows: ClientCsvRow[]; onRows: (rows: ClientCsvRow[]) => void; branchId: string | null }) {
  const [problem, setProblem] = useState(""), [issues, setIssues] = useState<string[]>([]), [checking, setChecking] = useState(false), [ok, setOk] = useState("");
  async function take(file: File | undefined) {
    onRows([]); setProblem(""); setIssues([]); setOk("");
    if (!file) return;
    setChecking(true);
    try {
      const read = readClientCsv(await file.text()), api = await originalApi(), branch = api.scope.branchId ?? branchId;
      if (!branch) throw new ApiError("VALIDATION", "Choose a branch in the menu first.");
      const checked = await api.previewImport({ branchId: branch, rows: read });
      if (checked.issues.length) setIssues(checked.issues.map((i) => `Row ${String(i["rowNumber"])}: ${String(i["code"]).toLowerCase().replaceAll("_", " ")}`));
      else { onRows(read); setOk(`${checked.validRows} of ${checked.totalRows} clients are ready to import.`); }
    } catch (e) { setProblem(e instanceof z.ZodError ? "A row is too long or empty. Check the file." : toApiError(e).message); } finally { setChecking(false); }
  }
  return (
    <div className="modal-form-part">
      <Field label="Client file" hint="A CSV file whose first line is externalRef,displayName. Up to 500 clients."><input type="file" accept=".csv,text/csv" required onChange={(e) => void take(e.target.files?.[0])} /></Field>
      {checking && <p role="status" className="field-hint">Checking the file…</p>}
      {ok && <p role="status" className="field-hint">{ok}</p>}
      {problem && <p role="alert" className="field-error">{problem}</p>}
      {issues.length > 0 && <div role="alert" className="field-error"><strong>Fix these rows, then choose the file again:</strong><ul>{issues.slice(0, 20).map((i) => <li key={i}>{i}</li>)}</ul>{issues.length > 20 && <p>And {issues.length - 20} more.</p>}</div>}
      {rows.length > 0 && <ul className="simple-list compact-list">{rows.slice(0, 3).map((r) => <li key={r.rowNumber}><div className="row"><span>{r.rowNumber}</span><span><strong>{r.displayName}</strong><small>{r.externalRef}</small></span></div></li>)}</ul>}
    </div>
  );
}
function ScheduleField({ loanId, rows, onRows }: { loanId: string; rows: DraftInstalment[]; onRows: (rows: DraftInstalment[]) => void }) {
  const schedule = useQuery({ queryKey: ["original", "schedule", loanId], queryFn: async () => (await originalApi()).schedule(loanId), retry: false });
  const [target, setTarget] = useState<{ principal: number; charges: number } | null>(null);
  useEffect(() => {
    if (!schedule.data || target) return;
    const open = schedule.data.installments.filter((r) => r.status === "open").map((r) => ({ dueOn: r.dueOn.slice(0, 10), principalDue: r.principalDue - r.principalPaid, interestDue: r.interestDue - r.interestPaid, penaltyDue: r.penaltyDue - r.penaltyPaid }));
    // What the original compares the proposal with. Shown so the person can see it add up before sending; the original has the last word.
    setTarget({ principal: open.reduce((n, r) => n + r.principalDue, 0), charges: open.reduce((n, r) => n + r.interestDue + r.penaltyDue, 0) });
    onRows(open.map((r) => ({ dueOn: r.dueOn, principalDue: String(r.principalDue), interestDue: String(r.interestDue), penaltyDue: String(r.penaltyDue) })));
  }, [schedule.data, target, onRows]);
  if (schedule.isError) return <p role="alert" className="field-error">{toApiError(schedule.error).message}</p>;
  if (!target) return <p role="status" className="field-hint">Loading the open instalments…</p>;
  const change = (i: number, next: Partial<DraftInstalment>) => onRows(rows.map((r, n) => (n === i ? { ...r, ...next } : r)));
  const principal = rows.reduce((n, r) => n + (whole(r.principalDue) || 0), 0), charges = rows.reduce((n, r) => n + (whole(r.interestDue) || 0) + (whole(r.penaltyDue) || 0), 0);
  return (
    <div className="modal-form-part">
      {rows.map((r, i) => (
        <fieldset key={i} className="instalment-row"><legend>Instalment {i + 1}</legend>
          <Field label="Due"><input type="date" required value={r.dueOn} onChange={(e) => change(i, { dueOn: e.target.value })} /></Field>
          <Field label="Principal"><AmountInput required value={r.principalDue} onChange={(v) => change(i, { principalDue: v })} /></Field>
          <Field label="Interest"><AmountInput required value={r.interestDue} onChange={(v) => change(i, { interestDue: v })} /></Field>
          <Field label="Penalty"><AmountInput required value={r.penaltyDue} onChange={(v) => change(i, { penaltyDue: v })} /></Field>
          <button type="button" className="icon-button" aria-label={`Remove instalment ${i + 1}`} disabled={rows.length === 1} onClick={() => onRows(rows.filter((_, n) => n !== i))}><Trash2 size={16} /></button>
        </fieldset>
      ))}
      <button type="button" className="button button-outline" disabled={rows.length >= 60} onClick={() => onRows([...rows, { dueOn: "", principalDue: "0", interestDue: "0", penaltyDue: "0" }])}><Plus size={15} /> Add instalment</button>
      <p role="status" className={principal === target.principal && charges === target.charges ? "field-hint" : "field-error"}>Principal {money(principal)} of {money(target.principal)} · interest and penalties {money(charges)} of {money(target.charges)}</p>
    </div>
  );
}
function PaymentsField({ chosen, onChosen }: { chosen: { id: string; amount: number }[]; onChosen: (rows: { id: string; amount: number }[]) => void }) {
  const [q, setQ] = useState(""), [asked, setAsked] = useState("");
  useEffect(() => { const t = setTimeout(() => setAsked(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const list = useQuery({ queryKey: ["original", "pick", "batch-payments", asked], queryFn: async () => (await originalApi()).list("payments", { queue: "posted", pageSize: 50, ...(asked ? { q: asked } : {}) }), retry: false });
  return (
    <fieldset className="modal-form-part payment-picks"><legend className="field-name">Payments <i aria-hidden>*</i></legend>
      <input type="search" aria-label="Find a payment" placeholder="Client or receipt number" value={q} onChange={(e) => setQ(e.target.value)} />
      {list.isError ? <p role="alert" className="field-error">{toApiError(list.error).message}</p> : !list.data ? <p role="status" className="field-hint">Loading payments…</p> : (
        <ul>{list.data.items.map((p) => <li key={p.id}><label><input type="checkbox" checked={chosen.some((c) => c.id === p.id)} onChange={(e) => onChosen(e.target.checked ? [...chosen, { id: p.id, amount: p.amount }] : chosen.filter((c) => c.id !== p.id))} /><span><strong>{p.clientName}</strong><small>{p.receiptReference} · {dateLabel(p.createdAt)}</small></span><b>{money(p.amount)}</b></label></li>)}{!list.data.items.length && <li><p className="field-hint">No posted payments match.</p></li>}</ul>
      )}
      <p role="status" className="field-hint">{chosen.length} chosen · recorded total {money(chosen.reduce((n, p) => n + p.amount, 0))}{list.data && list.data.total > list.data.items.length ? ` · newest ${list.data.items.length} of ${list.data.total} shown` : ""}. Upfund does not mark payments that are already in a batch, and refuses the batch if one is.</p>
    </fieldset>
  );
}

// ---------------------------------------------------------------- The form itself
const listOf = (f: FormField, me: Me, initial: Record<string, string>) => (typeof f.options === "function" ? f.options(me, initial) : f.options)?.map((o) => (typeof o === "string" ? ([o, o.charAt(0).toUpperCase() + o.slice(1).replaceAll("_", " ")] as const) : o));
export function OriginalForm({ action, me, initial, onClose, onDone }: { action: OriginalAction; me: Me; initial: Record<string, string>; onClose: () => void; onDone: (action: OriginalAction, result: unknown, sent: Record<string, string>) => void }) {
  const spec = originalForms[action], client = useQueryClient();
  // The key is made once, when the form opens. Every retry of this form carries it, so the original can tell a repeat from a new request.
  const [key] = useState(() => keyFor(action, initial));
  const shown = spec.fields.filter((f) => initial[`fixed:${f.key}`] === undefined);
  const [fields, setFields] = useState<Record<string, string>>(() => ({ ...Object.fromEntries(spec.fields.map((f) => [f.key, listOf(f, me, initial)?.[0]?.[0] ?? ""])), ...(action === "postBatch" ? { batchReference: `BATCH-${kampalaToday().replaceAll("-", "")}-${key.slice(0, 4).toUpperCase()}`, policyVersion: "v1" } : {}), ...(action === "decideBatch" ? { policyVersion: "v1" } : {}), ...initial, ...Object.fromEntries(Object.entries(initial).filter(([k]) => k.startsWith("fixed:")).map(([k, v]) => [k.slice(6), v])) }));
  const [extra, setExtra] = useState(noExtra), [issues, setIssues] = useState<Record<string, string>>({});
  const part = <K extends keyof Extra>(name: K) => (value: Extra[K]) => setExtra((e) => ({ ...e, [name]: value }));
  const [setSchedule] = useState(() => part("installments"));
  const mutation = useMutation({
    mutationFn: async () => {
      if (spec.fields.some((f) => f.type === "payments") && !extra.payments.length) throw new ApiError("VALIDATION", "Choose at least one payment.");
      if (spec.fields.some((f) => f.type === "csv") && !extra.rows.length) throw new ApiError("VALIDATION", "Choose a file that passes the check first.");
      for (const f of shown) if (["client", "loan", "product", "staff", "unassigned"].includes(f.type ?? "") && !fields[f.key]) throw new ApiError("VALIDATION", `Choose the ${f.label.toLowerCase()}.`);
      return submit(action, parseOriginalInput(action, fields, key, extra), await originalApi(), me.branchId);
    },
    onSuccess: (r) => { void client.invalidateQueries({ queryKey: ["original"] }); onDone(action, r, fields); },
    onError: (err) => { if (err instanceof z.ZodError) setIssues(Object.fromEntries(err.issues.map((i) => [String(i.path[0]), i.message]))); },
  });
  const failure = mutation.error, problem = failure && !(failure instanceof z.ZodError) ? toApiError(failure) : null;
  const uncertain = problem !== null && ["TIMEOUT", "NETWORK", "NOT_AVAILABLE"].includes(problem.code);
  const change = (name: string, value: string) => { setFields((f) => ({ ...f, [name]: value })); setIssues({}); };

  return (
    <Modal title={spec.title} eyebrow={initial["about"] ?? "Upfund"} onClose={mutation.isPending ? () => undefined : onClose}>
      <form className="modal-form" onSubmit={(e) => { e.preventDefault(); if (mutation.isPending) return; setIssues({}); mutation.mutate(); }}>
        {spec.note && <p className="field-hint">{spec.note}</p>}
        {/* After a lost reply, only the very same request may be sent again. */}
        <fieldset disabled={mutation.isPending || uncertain} className="modal-form plain-fieldset">
          {shown.filter((f) => !f.when || f.when(fields)).map((f) => {
            const options = listOf(f, me, initial), value = fields[f.key] ?? "", common = { required: !f.optional, maxLength: f.max ?? 160 };
            return (
              <div key={f.key}>
                {f.type === "csv" ? <CsvField rows={extra.rows} onRows={part("rows")} branchId={me.branchId} />
                  : f.type === "schedule" ? <ScheduleField loanId={initial["loanId"] ?? ""} rows={extra.installments} onRows={setSchedule} />
                    : f.type === "payments" ? <PaymentsField chosen={extra.payments} onChosen={part("payments")} />
                      : f.type && ["client", "loan", "product", "staff", "unassigned"].includes(f.type) ? <Choose field={f} value={value} chosen={initial[`name:${f.key}`]} onChange={(id) => change(f.key, id)} />
                        : f.type === "check" ? <label className="check-row"><input type="checkbox" required checked={value === "true"} onChange={(e) => change(f.key, String(e.target.checked))} /> {f.label}</label>
                          : <Field label={f.label} {...(f.hint ? { hint: f.hint } : {})}>
                            {options ? <select value={value} required onChange={(e) => change(f.key, e.target.value)}>{options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select>
                              : f.type === "amount" ? <AmountInput required={!f.optional} value={value} onChange={(v) => change(f.key, v)} />
                                : f.type === "area" ? <textarea {...common} maxLength={f.max ?? 4000} rows={3} value={value} onChange={(e) => change(f.key, e.target.value)} />
                                  : <input {...common} type={f.type === "number" ? "number" : f.type === "date" ? "date" : f.type === "phone" ? "tel" : "text"} {...(f.type === "number" ? { step: "any", min: 0 } : {})} autoComplete="off" value={value} onChange={(e) => change(f.key, e.target.value)} />}
                          </Field>}
                {issues[f.key] && <p className="field-error" role="alert">{f.label.replace(/ \(.*\)$/, "")}: {issues[f.key]}</p>}
              </div>
            );
          })}
        </fieldset>
        {problem && <p role="alert" className="error-banner">{problem.message}</p>}
        {failure instanceof z.ZodError && !Object.keys(issues).some((k) => shown.some((f) => f.key === k)) && <p role="alert" className="error-banner">Check what was entered: {Object.values(issues)[0]}</p>}
        {uncertain && <p className="field-hint">{spec.money ? "It may already be saved. Send it again from here: Upfund recognises the repeat and saves it once." : "It may already be saved. Close this and check the record before trying again."}</p>}
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>{uncertain ? "Close" : "Cancel"}</button>
          <button className="button button-primary" disabled={mutation.isPending || (uncertain && !spec.money)}>{mutation.isPending ? "Saving…" : uncertain ? "Send again" : spec.confirm ?? spec.title}</button>
        </div>
      </form>
    </Modal>
  );
}
