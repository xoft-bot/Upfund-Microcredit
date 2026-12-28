// Clients, applications, loans and payments, read from original Upfund.
import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Printer } from "lucide-react";
import { BrandSymbol } from "@/components/brand/logo";
import type { NativeList, OriginalApi } from "@/lib/api/upfund/native";
import { SearchField } from "./lists";
import { nextLoanStatus, payable } from "./original-forms";
import { Action, cell, DateField, Facts, NativeTable, Pager, RecordLink, roleIs, SaveRows, Section, State, Tabs, text, useOriginal, useOriginalSearch, type Columns, type Row, type ScreenProps } from "./original-parts";
import { dateLabel, EmptyState, Modal, money, PageIntro, StatRow, StatusPill } from "./ui";

type Counts = Awaited<ReturnType<OriginalApi["queues"]>>;
/** Read again whenever a list opens, so a tab's number never disagrees with the rows under it. */
export const useCounts = (enabled = true) => useOriginal(["counts"], (a) => a.queues(), enabled, true);
/** The original counts by its own stages. Its "in review" and "active" lists each cover several of them, so the tab adds those counts. */
const grouped: Record<string, readonly string[]> = { "applications:in_review": ["submitted", "kyc_verified", "risk_assessed"], "loans:active": ["active", "disbursed"] };
export function queueCount(counts: Counts | undefined, module: "applications" | "loans" | "payments", queue: string): number | undefined {
  if (!counts) return undefined;
  return (grouped[`${module}:${queue}`] ?? [queue]).reduce((n, status) => n + (counts[module][status] ?? 0), 0);
}
const queues: Partial<Record<NativeList, readonly (readonly [string, string])[]>> = {
  applications: [["draft", "Drafts"], ["in_review", "In review"], ["approved", "Approved"], ["rejected", "Rejected"]],
  loans: [["approved", "To pay out"], ["active", "Active"], ["due_today", "Due today"], ["overdue", "Overdue"], ["defaulted", "Defaulted"], ["written_off", "Written off"], ["completed", "Completed"]],
  payments: [["posted", "Posted"], ["pending_reconciliation", "Waiting for a batch"], ["recorded", "Recorded"], ["verified", "Verified"], ["reversed", "Reversed"]],
};
const columns: Record<NativeList, Columns> = {
  clients: [["displayName", "Client"], ["externalRef", "Reference"], ["createdAt", "Added"]],
  applications: [["clientName", "Client"], ["productName", "Product"], ["requestedAmount", "Requested"], ["createdAt", "Started"], ["status", "Stage"]],
  loans: [["clientName", "Client"], ["principalAmount", "Principal"], ["outstandingPrincipal", "Principal left"], ["createdAt", "Approved"], ["status", "Status"]],
  payments: [["clientName", "Client"], ["receiptReference", "Receipt"], ["amount", "Received"], ["paymentMethod", "Method"], ["createdAt", "Recorded"], ["status", "Status"]],
};
const titles: Record<NativeList, string> = { clients: "Clients", applications: "Applications", loans: "Loans", payments: "Payments" };

export function OriginalRecords({ name, me, open, title, fixedQueue }: ScreenProps & { name: NativeList; title?: string; fixedQueue?: string }) {
  const { search, set, page } = useOriginalSearch(), counts = useCounts(name !== "clients" && !roleIs(me, "marketing"));
  const [receipt, setReceipt] = useState<Row | null>(null);
  const queue = fixedQueue ?? search.queue ?? "";
  const ask = { page, ...(search.q ? { q: search.q } : {}), ...(queue ? { queue } : {}), ...(name === "applications" ? { ...(search.from ? { from: search.from } : {}), ...(search.to ? { to: search.to } : {}) } : {}) };
  const list = useOriginal([name, "list", ask], (a) => a.list(name, ask));
  const all = queues[name], clientRole = roleIs(me, "client");
  // Another list's rows must never stand in while this one loads.
  const query = { ...list, data: list.isPlaceholderData && !list.isFetching ? undefined : list.data };
  const add = name === "clients" ? "registerClient" as const : name === "applications" ? "createApplication" as const : name === "payments" ? "recordPayment" as const : null;
  const own: Record<string, string> = clientRole && me.clientId ? { "fixed:clientId": me.clientId } : {};
  return (
    <div className="content-stack">
      <PageIntro title={title ?? titles[name]} action={<>{name === "clients" && <Action action="importClients" me={me} open={open} />}{add && !fixedQueue && <Action action={add} me={me} open={open} initial={own} primary />}</>} />
      <section className="panel list-card">
        {all && !fixedQueue && <Tabs label="Status" value={queue} onChange={(id) => set({ queue: id || undefined })} tabs={[{ id: "", label: "All" }, ...all.map(([id, label]) => ({ id, label, count: queueCount(counts.data, name as "loans", id) }))]} />}
        <div className="toolbar">
          <SearchField label={`Search ${titles[name].toLowerCase()}`} placeholder={name === "payments" ? "Client or receipt number" : "Name or reference"} value={search.q ?? ""} onSearch={(q) => set({ q: q || undefined })} busy={list.isPlaceholderData && list.isFetching} />
          <div className="filter-selects">
            {name === "applications" && !fixedQueue && <><DateField label="From" value={search.from} onChange={(from) => set({ from })} /><DateField label="To" value={search.to} onChange={(to) => set({ to })} /></>}
            <SaveRows name={fixedQueue ? "payouts" : name} rows={query.data?.items ?? []} columns={columns[name]} />
          </div>
        </div>
        <State query={query} rows={6}>{(d) => <>
          <NativeTable label={titles[name]} rows={d.items} columns={columns[name]} empty={fixedQueue && !search.q ? "Nothing is waiting." : search.q || queue ? "Nothing matches. Clear the search or choose another tab." : "Nothing here yet."} open={(r) => (
            name === "payments" ? <div className="row-actions"><button type="button" className="button button-small button-outline" onClick={() => setReceipt(r)}>Receipt</button>{r["status"] === "posted" && <Action small action="reversePayment" me={me} open={open} label="Reverse" initial={{ paymentId: text(r["id"]), branchId: text(r["branchId"]), about: `${text(r["clientName"])} · ${text(r["receiptReference"])}` }} />}</div>
              : <RecordLink section={name} id={text(r["id"])} />)} />
          <Pager total={d.total} page={page} size={d.pageSize} set={(p) => set({ page: p })} />
        </>}</State>
      </section>
      {receipt && <OriginalReceipt row={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}

/** A receipt made only of what the original returned for this payment. */
export function OriginalReceipt({ row, onClose }: { row: Row; onClose: () => void }) {
  const lines: Columns = [["clientName", "Client"], ["createdAt", "Recorded"], ["paymentMethod", "Method"], ["principalAmount", "To principal"], ["interestAmount", "To interest"], ["penaltyAmount", "To penalties"], ["overpaymentAmount", "Held as overpayment"], ["outstandingPrincipal", "Principal left"], ["loanStatus", "Loan status"]];
  const ref = text(row["receiptReference"]) || text(row["id"]) || text(row["paymentId"]);
  return (
    <Modal title={ref} eyebrow="Receipt" onClose={onClose}>
      <div className="print-area" data-testid="receipt">
        <div className="receipt-head"><strong><BrandSymbol /> upfund</strong><span>Receipt {ref}</span></div>
        <div className="receipt-amount"><b>{cell(row, "amount")}</b>{row["status"] !== undefined && row["status"] !== "posted" && <StatusPill value={text(row["status"])} />}</div>
        <dl className="detail-list">{lines.filter(([key]) => row[key] !== undefined && row[key] !== null).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{cell(row, key)}</dd></div>)}</dl>
        <div className="modal-actions no-print"><button type="button" className="button button-ghost" onClick={onClose}>Close</button><button type="button" className="button button-primary" onClick={() => window.print()}><Printer size={15} /> Print or save</button></div>
      </div>
    </Modal>
  );
}

const Back = ({ section, label }: { section: string; label: string }) => <Link to="/upfund" search={{ section }} className="text-link"><ArrowLeft size={14} /> {label}</Link>;
/** Who did what to one record. The original keeps this trail for administrators, managers, officers and accountants. */
function Trail({ id, me }: { id: string; me: ScreenProps["me"] }) {
  const [page, setPage] = useState(1), may = roleIs(me, "admin", "manager", "officer", "accountant");
  const q = useOriginal(["audit", id, page], (a) => a.audit({ entityId: id, page }), may);
  if (!may) return null;
  return <Section title="History"><State query={q} shape="list">{(d) => <><NativeTable rows={d.items} columns={[["action", "What happened"], ["actorName", "By"], ["createdAt", "When"]]} /><Pager total={d.total} page={page} size={d.pageSize} set={setPage} /></>}</State></Section>;
}

export function OriginalClient({ id, me, open }: ScreenProps & { id: string }) {
  const client = useOriginal(["client", id], (a) => a.client(id)), ref = client.data?.externalRef ?? "", staff = roleIs(me, "admin", "manager", "officer");
  const kyc = useOriginal(["kyc", ""], (a) => a.kycQueue(), staff);
  // The original has no feed for one client. Its search covers name and reference, so rows of anyone else are left out by client.
  const applications = useOriginal(["applications", "of", ref], (a) => a.list("applications", { q: ref, pageSize: 100 }), staff && ref !== "");
  const loans = useOriginal(["loans", "of", ref], (a) => a.list("loans", { q: ref, pageSize: 100 }), ref !== "");
  const name = client.data?.displayName ?? "", payments = useOriginal(["payments", "of", name], (a) => a.list("payments", { q: name, pageSize: 100 }), staff && name !== "");
  const [receipt, setReceipt] = useState<Row | null>(null);
  const mine = (rows: { clientId?: string | undefined }[]) => rows.filter((r) => r.clientId === id) as Row[];
  const part = (found: { total: number; items: unknown[] }) => found.total > found.items.length && <p className="panel-note">Upfund found {found.total} records for this search and gives 100 at a time, so some may be missing here.</p>;
  return (
    <div className="content-stack"><Back section="clients" label="Clients" />
      <State query={client}>{(d) => <>
        <PageIntro record title={d.displayName} action={<><Action action="clientKyc" me={me} open={open} initial={{ clientId: id, branchId: d.branchId, about: d.displayName }} /><Action action="createApplication" me={me} open={open} primary initial={{ "fixed:clientId": id, branchId: d.branchId, about: d.displayName }} /></>} />
        <div className="record-pair">
          <Section title="Details" pad><Facts row={d} items={[["externalRef", "Reference"], ["createdAt", "Added"]]} /><p className="field-hint">Upfund does not keep a phone number, ID number, location or one combined balance for a client.</p></Section>
          {staff && <Section title="Identity" pad><State query={kyc} shape="list" rows={2}>{(k) => { const row = k.items.find((i) => i["clientId"] === id); return row ? <Facts row={row} items={[["status", "Status"], ["verificationMethod", "Checked by"], ["evidenceNotes", "What was seen"], ["reviewedAt", "Decided"]]} /> : <p className="field-hint">Not among the 250 identity records Upfund returns.</p>; }}</State></Section>}
        </div>
      </>}</State>
      <Section title="Loans"><State query={loans}>{(l) => <><NativeTable rows={mine(l.items)} columns={[["principalAmount", "Principal"], ["outstandingPrincipal", "Principal left"], ["createdAt", "Approved"], ["status", "Status"]]} open={(r) => <RecordLink section="loans" id={text(r["id"])} />} />{part(l)}</>}</State></Section>
      {staff && <Section title="Applications"><State query={applications}>{(l) => <><NativeTable rows={mine(l.items)} columns={[["productName", "Product"], ["requestedAmount", "Requested"], ["createdAt", "Started"], ["status", "Stage"]]} open={(r) => <RecordLink section="applications" id={text(r["id"])} />} />{part(l)}</>}</State></Section>}
      {staff && <Section title="Payments"><State query={payments}>{(l) => <><NativeTable rows={mine(l.items)} columns={[["receiptReference", "Receipt"], ["amount", "Received"], ["createdAt", "Recorded"], ["status", "Status"]]} open={(r) => <button type="button" className="button button-small button-outline" onClick={() => setReceipt(r)}>Receipt</button>} />{part(l)}</>}</State></Section>}
      <Trail id={id} me={me} />
      {receipt && <OriginalReceipt row={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}

const steps = [["draft", "Draft"], ["submitted", "Submitted"], ["kyc_verified", "Identity"], ["risk_assessed", "Risk"], ["approved", "Approved"]] as const;
export function OriginalApplication({ id, me, open }: ScreenProps & { id: string }) {
  const q = useOriginal(["application", id], (a) => a.application(id)), staff = roleIs(me, "admin", "manager", "officer");
  const timeline = useOriginal(["timeline", id], (a) => a.applicationTimeline(id));
  // The original does not return the new loan's number with the application, but every loan carries its application's.
  const approved = q.data?.status === "approved", ref = q.data?.clientExternalRef ?? q.data?.clientName ?? "";
  const loans = useOriginal(["loans", "of", ref], (a) => a.list("loans", { q: ref, pageSize: 100 }), approved && ref !== "");
  const loan = loans.data?.items.find((l) => l.applicationId === id);
  return (
    <div className="content-stack"><Back section="applications" label="Applications" />
      <State query={q}>{(d) => {
        const first = { applicationId: id, about: `${d.clientName} · ${money(d.requestedAmount)}` }, at = steps.findIndex(([s]) => s === d.status);
        // The original keeps one identity record per client and only moves it on from "pending" (state-machines.ts), so an application by
        // a client already checked cannot pass the identity step until fresh evidence puts that record back to pending.
        const again = d.status === "submitted" && (d.kycStatus === "verified" || d.kycStatus === "rejected");
        const own = d.status === "risk_assessed" && d.createdBy === me.userId; // the original refuses a decision by the person who started it
        const act: ReactNode = d.status === "draft" ? <Action action="submitApplication" me={me} open={open} initial={first} primary /> : d.status === "submitted" ? again ? <Action action="clientKyc" me={me} open={open} label="Send fresh evidence" initial={{ clientId: d.clientId, branchId: d.branchId, "fixed:status": "pending", about: d.clientName }} primary /> : <Action action="reviewKyc" me={me} open={open} initial={first} primary /> : d.status === "kyc_verified" ? <Action action="assessRisk" me={me} open={open} initial={first} primary /> : d.status === "risk_assessed" ? own ? null : <Action action="decideApplication" me={me} open={open} initial={first} primary /> : loan ? <Link className="button button-primary" to="/upfund" search={{ section: "loans", id: loan.id }}>Open loan</Link> : null;
        return <>
          <PageIntro record title={d.clientName} action={act} />
          {d.status === "rejected" ? <p><StatusPill value="rejected" /></p> : <ol className="stage-line" aria-label="Progress">{steps.map(([s, label], i) => <li key={s} className={i < at || approved ? "stage-done" : i === at ? "stage-now" : ""} aria-current={i === at ? "step" : undefined}>{label}</li>)}</ol>}
          {again && staff && <p className="notice-warning" role="status">This client's identity was already {d.kycStatus} before this application. Upfund needs fresh evidence first, then the identity check opens here.</p>}
          {own && roleIs(me, "admin", "manager") && <p className="notice-warning" role="status">You started this application, so someone else must decide it.</p>}
          <div className="record-pair">
            <Section title="Application" pad><Facts row={d} items={[["requestedAmount", "Requested"], ["productName", "Product"], ["clientExternalRef", "Client reference"], ["createdAt", "Started"], ["status", "Stage"]]} />{staff && <Link className="text-link" to="/upfund" search={{ section: "clients", id: d.clientId }}>Open client</Link>}</Section>
            <Section title="Evidence" pad><Facts row={d} items={[["kycStatus", "Identity"], ["verificationMethod", "Checked by"], ["kycEvidenceNotes", "What was seen"], ["riskScore", "Risk score"], ["riskGrade", "Grade"], ["riskPolicyVersion", "Policy"], ["riskRationale", "Reasons"]]} /></Section>
          </div>
        </>;
      }}</State>
      {staff && <Security id={id} me={me} open={open} draft={q.data?.status === "draft"} />}
      <Section title="Progress"><State query={timeline} shape="list">{(d) => <NativeTable rows={d} columns={[["toState", "Stage"], ["reason", "Note"], ["createdAt", "When"]]} />}</State></Section>
    </div>
  );
}
function Security({ id, me, open, draft }: ScreenProps & { id: string; draft: boolean }) {
  const q = useOriginal(["security", id], (a) => a.security(id)), first = { applicationId: id };
  return <>
    <Section title="Guarantors" action={draft && <Action small action="addGuarantor" me={me} open={open} initial={first} />}><State query={q} shape="list" rows={2}>{(d) => <NativeTable rows={d.guarantors} columns={[["fullName", "Name"], ["phone", "Phone"], ["relationship", "Relationship"], ["consentMethod", "Consent"]]} empty={draft ? "None added." : "None added. Upfund only takes them while an application is a draft."} />}</State></Section>
    <Section title="Collateral" action={draft && <Action small action="addCollateral" me={me} open={open} initial={first} />}><State query={q} shape="list" rows={2}>{(d) => <NativeTable rows={d.collateral} columns={[["assetType", "Type"], ["description", "Description"], ["estimatedValue", "Estimated value"], ["status", "Status"]]} empty={draft ? "None added." : "None added. Upfund only takes it while an application is a draft."} open={(r) => (r["status"] === "submitted" ? <Action small action="reviewCollateral" me={me} open={open} initial={{ collateralId: text(r["id"]), about: text(r["assetType"]) }} /> : null)} />}</State></Section>
  </>;
}

const instalments: Columns = [["dueOn", "Due"], ["principalDue", "Principal"], ["principalPaid", "Principal paid"], ["interestDue", "Interest"], ["interestPaid", "Interest paid"], ["penaltyDue", "Penalty"], ["remainingAmount", "Left"], ["status", "Status"]];
export function OriginalLoan({ id, me, open }: ScreenProps & { id: string }) {
  const q = useOriginal(["loan", id], (a) => a.loan(id)), schedule = useOriginal(["schedule", id], (a) => a.schedule(id));
  const staff = roleIs(me, "admin", "manager", "officer"), changes = useOriginal(["restructures", id], (a) => a.restructures(id), staff);
  const [receipt, setReceipt] = useState<string | null>(null);
  const next = schedule.data?.installments.find((r) => r.status === "open");
  return (
    <div className="content-stack"><Back section="loans" label="Loans" />
      <State query={q}>{(d) => {
        const first = { "fixed:loanId": id, loanId: id, branchId: d.branchId, clientId: d.clientId, about: d.clientName ?? "Loan" };
        return <>
          <PageIntro record title={d.clientName ?? "Loan"} action={<>
            {d.status === "approved" && <Action action="disburse" me={me} open={open} initial={{ ...first, reference: `DSB-${id.slice(0, 8)}`, about: `${d.clientName ?? "Loan"} · ${money(d.principalAmount)}` }} primary />}
            {(nextLoanStatus[d.status]?.length ?? 0) > 0 && <Action action="transitionLoan" me={me} open={open} initial={{ ...first, current: d.status }} />}
            {payable.has(d.status) && <Action action="recordPayment" me={me} open={open} initial={first} primary />}
          </>} />
          <StatRow items={[
            { label: d.status === "approved" ? "Payout status" : "Principal left", value: d.status === "approved" ? "Awaiting payout" : money(d.outstandingPrincipal), tone: d.status === "overdue" || d.status === "defaulted" ? "danger" : "info", testId: "principal-left" },
            { label: d.status === "approved" ? "Approved principal" : "Paid out", value: money(d.principalAmount), ...(d.status === "approved" ? { sub: "Awaiting payout" } : {}) },
            { label: payable.has(d.status) ? "Next instalment" : "Left unpaid", value: next ? money(next.remainingAmount) : "None", ...(next ? { sub: `Due ${dateLabel(next.dueOn)}` } : {}), tone: "warning" },
            { label: "Status", value: <StatusPill value={d.status} /> },
          ]} />
          <Section title="Instalments"><State query={schedule}>{(s) => s.installments.length ? <>
            <NativeTable label="Instalments" rows={s.installments.filter((r) => r.status !== "restructured")} columns={instalments} />
            {s.installments.some((r) => r.status === "restructured") && <details className="replaced"><summary>Replaced instalments</summary><NativeTable label="Replaced instalments" rows={s.installments.filter((r) => r.status === "restructured")} columns={instalments} /></details>}
            <p className="panel-note">Upfund pays the oldest instalment first: its principal, then its penalty, then its interest. A loan completes when its principal reaches zero, even if interest is still open. "Left" leaves out other charges.</p></> : <p className="list-empty">Upfund creates instalments when the application is approved.</p>}</State></Section>
          <Section title="Payments"><NativeTable label="Payments" rows={d.payments} columns={[["receiptReference", "Receipt"], ["amount", "Received"], ["createdAt", "Recorded"], ["status", "Status"]]} open={(r) => <div className="row-actions">{staff && <button type="button" className="button button-small button-outline" onClick={() => setReceipt(text(r["receiptReference"]))}>Receipt</button>}{r["status"] === "posted" && <Action small action="reversePayment" me={me} open={open} label="Reverse" initial={{ paymentId: text(r["id"]), branchId: d.branchId, about: `${d.clientName ?? ""} · ${text(r["receiptReference"])}` }} />}</div>} /></Section>
          {staff && <Section title="Schedule changes" action={["active", "overdue", "defaulted"].includes(d.status) && <Action small action="proposeRestructure" me={me} open={open} initial={first} />}><State query={changes} shape="list" rows={2}>{(rows) => <NativeTable rows={rows} columns={[["reason", "Reason"], ["submittedByName", "Proposed by"], ["submittedAt", "When"], ["status", "Status"], ["decisionReason", "Decision note"]]} open={(r) => (r["status"] === "pending" && r["submittedBy"] !== me.userId ? <Action small action="decideRestructure" me={me} open={open} label="Review" initial={{ restructureId: text(r["id"]), about: `${Array.isArray(r["installments"]) ? r["installments"].length : ""} instalments` }} /> : null)} />}</State></Section>}
        </>;
      }}</State>
      <Trail id={id} me={me} />
      {receipt !== null && <FoundReceipt reference={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}
/** The loan page only gets a payment's total, so the full receipt is read from the payments list by its number. */
function FoundReceipt({ reference, onClose }: { reference: string; onClose: () => void }) {
  const q = useOriginal(["receipt", reference], (a) => a.list("payments", { q: reference, pageSize: 5 })), row = q.data?.items.find((p) => p.receiptReference === reference);
  if (row) return <OriginalReceipt row={row} onClose={onClose} />;
  return <Modal title="Receipt" eyebrow={reference} onClose={onClose}><div className="modal-form"><State query={q} shape="list">{() => <EmptyState title="Not found" detail="Upfund did not return this payment for your role." />}</State></div></Modal>;
}

export function OriginalSearchResults({ q }: { q: string }) {
  const found = useOriginal(["search", q], (a) => a.search(q), q.length >= 2);
  const groups = [["clients", "Clients", [["displayName", "Client"], ["externalRef", "Reference"]]], ["loans", "Loans", [["clientName", "Client"], ["status", "Status"]]], ["applications", "Applications", [["clientName", "Client"], ["status", "Stage"]]], ["receipts", "Receipts", [["receiptReference", "Receipt"], ["status", "Status"]]]] as const;
  if (q.length < 2) return <EmptyState title="Search Upfund" detail="Type at least two characters of a name, reference or receipt number." />;
  return (
    <div className="content-stack"><PageIntro record title={`Results for ${q}`} />
      <State query={found}>{(d) => groups.every(([key]) => !d[key].length) ? <EmptyState title="Nothing found" detail="Check the spelling, or try the client's reference." /> : <>{groups.filter(([key]) => d[key].length).map(([key, title, cols]) => (
        <Section key={key} title={title}><NativeTable rows={d[key]} columns={cols} open={(r) => (key === "receipts" ? <RecordLink section="loans" id={text(r["loanId"])}>Open loan</RecordLink> : <RecordLink section={key} id={text(r["id"])} />)} />{d[key].length === 20 && <p className="panel-note">The first 20 are shown. Type more to narrow it down.</p>}</Section>
      ))}</>}</State>
    </div>
  );
}
