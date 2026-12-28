import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, Loader2, Plus, Printer } from "lucide-react";
import {
  actions, applicationRecordQuery, clientRecordQuery, correctionsQuery, directoryQuery, has, loanRecordQuery, newRequestKey, pageQuery, productsQuery, statementQuery, summaryQuery,
  type ApplicationRecord, type AuditEntry, type ClientRecord, type Loan, type Method, type Quote,
} from "@/lib/workspace";
import { actionWord } from "./words";
import { ReceiptModal } from "./receipt";
import {
  compactMoney, dateLabel, EmptyState, ErrorState, ExportButton, Guard, initials, kampalaToday, Loadable, methodLabel, Modal, money, Notice, PageIntro, ReasonModal, Skeleton, StatRow, StatusPill, TableWrap, timeLabel,
  useCollect, useNotice, useRoles, useRun, useTab, type NoticeApi,
} from "./ui";
import { AmountInput, Field, PhoneInput } from "./inputs";
import { BackLink, ExportAll, SearchField, StatSkeleton, useListState, usePage } from "./lists";
import { ApplicationActions, KycPanel, LoanCard, LoanDrawer, LoanPayments, LoanSchedule, MethodPicker, NoMatch, RecordPaymentModal, WriteOffButton } from "./workspace";

function RecordHead({ name, sub, status, children }: { name: string; sub: React.ReactNode; status: string; children?: React.ReactNode }) {
  return (
    <header className="record-head">
      <div className="avatar avatar-large avatar-teal">{initials(name)}</div>
      <div className="record-title"><h2>{name}</h2><span className="mono-sub">{sub}</span></div>
      <StatusPill value={status} />
      {children && <div className="record-actions no-print">{children}</div>}
    </header>
  );
}
function Details({ rows }: { rows: [string, React.ReactNode][] }) {
  return <dl className="detail-list">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}
function Trail({ items }: { items: AuditEntry[] }) {
  const directory = useQuery(directoryQuery);
  if (!items.length) return <p className="list-empty">Nothing recorded yet</p>;
  return <ul className="simple-list" data-testid="trail">{items.map((a) => <li key={a.id}><div className="row"><span className="dot fill-info" /><div><strong>{actionWord(a.action)}</strong><small>{a.actorId ? directory.data?.[a.actorId] ?? "Staff" : "System"}{a.reason ? ` · ${a.reason}` : ""}</small></div><small>{timeLabel(a.at)}</small></div></li>)}</ul>;
}
function Problem({ error, retry, back }: { error: Error; retry: () => void; back: React.ReactNode }) {
  const gone = "code" in error && error.code === "NOT_FOUND";
  return <div className="content-stack">{back}<section className="panel">{gone ? <EmptyState title="Record not found" detail={error.message} /> : <ErrorState onRetry={retry} />}</section></div>;
}
const Loading = () => <div className="content-stack"><Skeleton className="h-20" /><Skeleton className="h-24" /><Skeleton className="h-60" /></div>;

// ---------------------------------------------------------------- Loans
export function LoansPage() {
  const { search, set } = useListState();
  const summary = useQuery(summaryQuery), products = useQuery(productsQuery);
  const query = { q: search.q, status: search.status, product: search.product };
  const list = usePage("loans", query);
  const [openId, setOpenId] = useState<string | null>(null);
  const records = has("clientRecord"), filtered = Boolean(search.q || search.status || search.product);
  const s = summary.data, open = (list.rows.data ?? []).find((l) => l.id === openId);
  return (
    <div className="content-stack">
      <PageIntro title="Loans" action={<ExportAll list="loans" query={query} name="loans" disabled={!list.total} head={["Loan", "Client", "Product", "Lent", "Principal owed", "Interest owed", "Penalties owed", "Total owed", "Next due", "Days overdue", "Status", "Branch"]} row={(l) => [l.ref, l.clientName, l.productName, l.principalAmount, l.outstandingPrincipal, l.outstandingInterest, l.outstandingPenalty, l.totalOutstanding, l.nextDueOn, l.daysOverdue, l.status, l.branchName]} />} />
      {!s && <StatSkeleton count={4} failed={summary.isError} />}
      {s && <StatRow items={[{ label: "open loans", value: s.open_loans, tone: "info" }, { label: "principal owed", value: compactMoney(s.balance), testId: "loans-balance" }, { label: "overdue", value: s.overdue_count, sub: compactMoney(s.overdue_amount), tone: "danger" }, { label: "written off", value: compactMoney(s.written_off_total) }]} />}
      <section className="panel">
        <div className="toolbar toolbar-wrap">
          <SearchField label="Search loans" placeholder="Search by client name, loan reference or phone" value={search.q ?? ""} onSearch={(q) => set({ q })} busy={list.searching} testId="input-search-loans" />
          <div className="filter-selects">
            <select aria-label="Status" value={search.status ?? ""} onChange={(e) => set({ status: e.target.value })} data-testid="select-loan-status"><option value="">Every status</option><option value="active">Active</option><option value="overdue">Overdue</option><option value="completed">Completed</option><option value="written_off">Written off</option></select>
            <select aria-label="Product" value={search.product ?? ""} onChange={(e) => set({ product: e.target.value })}><option value="">Every product</option>{(products.data ?? []).map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}</select>
            <span className="result-count" role="status">{list.result.data ? `${list.total.toLocaleString("en-UG")} ${list.total === 1 ? "loan" : "loans"}` : ""}</span>
          </div>
        </div>
        <Loadable query={list.rows} empty={filtered ? <NoMatch what="loan" clear={() => set({ q: undefined, status: undefined, product: undefined })} /> : <EmptyState title="No loans yet" detail="Loans appear here once they are paid out." />}>
          {(rows) => <><TableWrap><table className="data-table" data-testid="table-loans">
            <thead><tr><th>Client</th><th>Product</th><th className="text-right">Lent</th><th className="text-right">Still owed</th><th>Next due</th><th>Status</th></tr></thead>
            <tbody>{rows.map((l) => (
              <tr key={l.id} className={l.status === "overdue" ? "row-overdue" : ""}>
                <td><div className="person-cell"><div className="avatar avatar-teal">{initials(l.clientName)}</div><div>{records ? <Link to="/loans/$loanId" params={{ loanId: l.id }} className="record-link" data-testid={`link-loan-${l.ref}`}>{l.clientName}</Link> : <button type="button" className="record-link" onClick={() => setOpenId(l.id)}>{l.clientName}</button>}<span className="mono-sub">{l.ref}</span></div></div></td>
                <td>{l.productName}</td><td className="font-data text-right">{money(l.principalAmount)}</td><td className="font-data text-right">{money(l.totalOutstanding)}</td><td>{dateLabel(l.nextDueOn)}</td>
                <td><StatusPill value={l.status} />{l.status === "overdue" && <small className="mono-sub"> {l.daysOverdue} days</small>}</td>
              </tr>
            ))}</tbody>
          </table></TableWrap>{list.pager}</>}
        </Loadable>
      </section>
      {open && <LoanDrawer loan={open} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function AmountModal({ title, eyebrow, summary, most, confirm, reason, withMethod = true, pending, api, onClose, onSubmit }: {
  title: string; eyebrow: string; summary: string; most: number; confirm: string; reason?: string; withMethod?: boolean; pending: boolean; api: NoticeApi; onClose: () => void; onSubmit: (d: { amount: number; method: Method; reason: string }) => void;
}) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<Method>("mobile_money");
  const [why, setWhy] = useState("");
  const value = Number(amount), wrong = amount !== "" && (!Number.isInteger(value) || value <= 0 || value > most);
  return (
    <Modal title={title} eyebrow={eyebrow} onClose={onClose} api={api}>
      <form className="modal-form" onSubmit={(e) => { e.preventDefault(); onSubmit({ amount: value, method, reason: why }); }}>
        <div className="summary-line"><span>{summary}</span><b>{money(most)}</b></div>
        <Field label="Amount"><div className="input-prefix"><span>UGX</span><AmountInput  value={amount} onChange={setAmount} required aria-invalid={wrong} data-testid="input-amount" /></div></Field>
        {wrong && <p className="field-error" role="alert">Enter a whole amount up to {money(most)}.</p>}
        {withMethod && <MethodPicker method={method} onChange={setMethod} />}
        {reason && <Field label={reason}><textarea rows={2} minLength={3} required value={why} onChange={(e) => setWhy(e.target.value)} data-testid="input-amount-reason" /></Field>}
        <div className="modal-actions"><button type="button" className="button button-ghost" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary" disabled={pending || !amount || wrong || (Boolean(reason) && why.trim().length < 3)} data-testid="button-confirm-amount">{pending && <Loader2 className="spin" size={15} />} {confirm}</button></div>
      </form>
    </Modal>
  );
}
export { AmountModal };

export function RecoveryButton({ loan, api, small }: { loan: Pick<Loan, "id" | "ref" | "clientName">; api: NoticeApi; small?: boolean }) {
  const { can } = useRoles();
  const inner = useNotice();
  const run = useRun(actions.recordRecovery, inner);
  const [key, setKey] = useState<string | null>(null);
  const corrections = useQuery({ ...correctionsQuery, enabled: key !== null });
  const w = corrections.data?.writeOffs.find((x) => x.loanId === loan.id), left = w ? w.principal + w.interestWaived + w.penaltyWaived - w.recovered : 0;
  if (!can("recordRecovery") || !has("recovery")) return null;
  return (
    <>
      <button className={`button button-outline ${small ? "button-small" : ""}`} onClick={() => { inner.clear(); setKey(newRequestKey()); }} data-testid={`button-recovery-${loan.ref}`}>Record recovery</button>
      {key && w && <AmountModal title="Money recovered" eyebrow={`${loan.ref} · ${loan.clientName}`} summary="Not yet recovered" most={left} confirm="Record recovery" pending={run.pending} api={inner} onClose={() => setKey(null)} onSubmit={(d) => run.run({ loanId: loan.id, amount: d.amount, method: d.method, requestKey: key }, "", () => { api.ok(`${money(d.amount)} recovered from ${loan.clientName}. The loan stays written off.`); setKey(null); })} />}
    </>
  );
}

const loanTabs = [{ id: "schedule", label: "Schedule" }, { id: "statement", label: "Statement" }, { id: "payments", label: "Payments" }, { id: "details", label: "Details" }] as const;
function LoanRecordView({ loanId }: { loanId: string }) {
  const { can } = useRoles();
  const api = useNotice(), inner = useNotice();
  const record = useQuery(loanRecordQuery(loanId)), statement = useQuery(statementQuery(loanId)), directory = useQuery(directoryQuery);
  const collect = useCollect();
  const refund = useRun(actions.requestRefund, inner);
  const { tab, bar } = useTab(loanTabs);
  const [paying, setPaying] = useState(false);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [refundKey, setRefundKey] = useState<string | null>(null);
  const back = <BackLink to="/loans" label="Loans" />;
  if (record.isError) return <Problem error={record.error} retry={() => record.refetch()} back={back} />;
  const r = record.data, s = statement.data;
  if (!r) return <Loading />;
  const l = r.loan, who = (id: string | null) => (id ? directory.data?.[id] ?? "Staff" : "Not assigned");
  return (
    <div className="content-stack">
      <div className="no-print">{back}</div>
      <RecordHead name={l.clientName} status={l.status} sub={<>{l.ref} · {l.productName} · {l.branchName}</>}>
        {collect(l) && <button className="button button-primary" onClick={() => setPaying(true)} data-testid="button-loan-pay"><Plus size={15} /> Record payment</button>}
        {l.status === "written_off" && <RecoveryButton loan={l} api={api} />}
        {l.credit > 0 && can("requestRefund") && <button className="button button-outline" onClick={() => { inner.clear(); setRefundKey(newRequestKey()); }} data-testid="button-ask-refund">Ask for refund</button>}
        <WriteOffButton loan={l} api={api} />
        <button className="button button-outline" onClick={() => window.print()}><Printer size={15} /> Print</button>
      </RecordHead>
      <Notice api={api} />
      <StatRow items={[{ label: "still owed", value: money(l.totalOutstanding), tone: l.status === "overdue" ? "danger" : "info", testId: "loan-owed" }, { label: "principal owed", value: money(l.outstandingPrincipal) }, { label: "interest owed", value: money(l.outstandingInterest) }, l.status === "written_off" ? { label: "recovered", value: money(l.recovered), tone: "success" } : l.credit > 0 ? { label: "client credit", value: money(l.credit), tone: "success" } : { label: "penalties owed", value: money(l.outstandingPenalty) }]} />
      {l.status === "overdue" && <p className="field-error">{l.daysOverdue} days overdue. The oldest unpaid instalment was due {dateLabel(l.nextDueOn)}.</p>}
      <section className="panel">
        {bar}
        {tab === "schedule" && (statement.isError ? <ErrorState onRetry={() => statement.refetch()} /> : s ? <LoanSchedule statement={s} /> : <Skeleton className="h-24" />)}
        {tab === "payments" && (statement.isError ? <ErrorState onRetry={() => statement.refetch()} /> : s ? <div className="panel-pad"><LoanPayments statement={s} api={api} /></div> : <Skeleton className="h-24" />)}
        {tab === "statement" && <>
          <TableWrap><table className="data-table data-table-compact" data-testid="table-statement">
            <thead><tr><th>Date</th><th>Entry</th><th className="text-right">Charged</th><th className="text-right">Paid</th><th className="text-right">Balance</th></tr></thead>
            <tbody>{r.rows.map((x) => <tr key={x.id}><td>{dateLabel(x.at)}</td><td><strong>{x.text}</strong> <span className="mono-sub">{x.ref}</span></td><td className="font-data text-right">{x.charged ? money(x.charged) : ""}</td><td className="font-data text-right">{x.paid ? money(x.paid) : ""}</td><td className="font-data text-right">{money(x.balance)}</td></tr>)}</tbody>
          </table></TableWrap>
          <div className="panel-foot no-print"><ExportButton name={`statement-${l.ref}`} head={["Date", "Entry", "Reference", "Charged", "Paid", "Balance"]} rows={() => r.rows.map((x) => [x.at.slice(0, 10), x.text, x.ref, x.charged, x.paid, x.balance])} /></div>
        </>}
        {tab === "details" && <div className="panel-pad split-grid">
          <div><h3 className="panel-title">Payout</h3><Details rows={[["Lent", money(l.principalAmount)], ["Processing fee", money(r.payout.fee)], ["Paid out", `${money(l.principalAmount - r.payout.fee)} by ${methodLabel(r.payout.method).toLowerCase()}`], ["Reference", r.payout.reference], ["Paid out on", timeLabel(l.disbursedAt)], ["Paid out by", r.payout.by ?? "—"], ["Approved by", r.payout.approvedBy ?? "—"]]} /></div>
          <div><h3 className="panel-title">People and security</h3><Details rows={[["Client", <Link key="c" to="/clients/$clientId" params={{ clientId: l.clientId }} className="record-link">{l.clientName}</Link>], ["Loan officer", who(l.officerId)], ["Collector", who(l.collectorId)], ["Guarantors", r.guarantors.length ? r.guarantors.map((g) => g.name).join(", ") : "None"], ["Collateral held", r.collateral.length ? money(r.collateral.filter((c) => c.status === "held").reduce((a, c) => a + c.value, 0)) : "None"]]} />
            {s?.write_off && <p className="field-hint">Written off {dateLabel(s.write_off.created_at)}: {money(s.write_off.principal_written_off)} · {s.write_off.reason}</p>}
            {r.recoveries.map((x) => <p className="field-hint" key={x.id}>{x.ref}: {money(x.amount)} recovered on {dateLabel(x.at)}</p>)}</div>
        </div>}
      </section>
      {paying && <RecordPaymentModal loan={l} onClose={() => setPaying(false)} pageNotice={api} onReceipt={setReceipt} />}
      {receipt && <ReceiptModal paymentId={receipt} onClose={() => setReceipt(null)} />}
      {refundKey && <AmountModal title="Ask for a refund" eyebrow={l.ref} summary="Client credit" most={l.credit} confirm="Ask for refund" reason="Reason" withMethod={false} pending={refund.pending} api={inner} onClose={() => setRefundKey(null)} onSubmit={(d) => refund.run({ loanId: l.id, amount: d.amount, reason: d.reason, requestKey: refundKey }, "", () => { api.ok("Refund asked for. Someone else must decide it."); setRefundKey(null); })} />}
    </div>
  );
}
export const LoanRecordPage = ({ loanId }: { loanId: string }) => <Guard capability="clientRecord" title="Loan" what="The full loan record"><LoanRecordView loanId={loanId} /></Guard>;

// ---------------------------------------------------------------- Client record
const clientTabs = [{ id: "summary", label: "Summary" }, { id: "loans", label: "Loans" }, { id: "repayments", label: "Repayments" }, { id: "documents", label: "Documents" }, { id: "security", label: "Guarantors and collateral" }, { id: "messages", label: "Messages" }, { id: "activity", label: "Activity" }] as const;
function ClientRecordView({ clientId }: { clientId: string }) {
  const api = useNotice();
  const record = useQuery(clientRecordQuery(clientId)), loans = useQuery(pageQuery("loans", { clientId, limit: 100 })), payments = useQuery(pageQuery("payments", { clientId, limit: 500 })), directory = useQuery(directoryQuery);
  const { tab, bar } = useTab(clientTabs);
  const [receipt, setReceipt] = useState<string | null>(null);
  const back = <BackLink to="/clients" label="Clients" />;
  if (record.isError) return <Problem error={record.error} retry={() => record.refetch()} back={back} />;
  const r = record.data;
  if (!r) return <Loading />;
  const c = r.client, mine = loans.data?.rows ?? [], paid = payments.data?.rows ?? [];
  const who = (id: string | null) => (id ? directory.data?.[id] ?? "Staff" : "Not assigned");
  const standing = r.overdue > 0 ? "overdue" : c.kycStatus !== "verified" ? c.kycStatus : r.owed > 0 ? "active" : "verified";
  return (
    <div className="content-stack">
      {back}
      <RecordHead name={c.displayName} status={standing} sub={<>{c.externalRef} · {c.location} · {c.branchName}</>} />
      <Notice api={api} />
      <StatRow items={[{ label: "still owes", value: money(r.owed), testId: "client-owed" }, { label: "overdue", value: money(r.overdue), tone: r.overdue > 0 ? "danger" : "success" }, { label: "next due", value: dateLabel(r.nextDueOn), tone: "warning" }, r.credit > 0 ? { label: "client credit", value: money(r.credit), tone: "success" } : { label: "total repaid", value: money(r.repaid), tone: "success" }]} />
      <section className="panel">
        {bar}
        {tab === "summary" && <div className="panel-pad split-grid">
          <div><h3 className="panel-title">Details</h3><Details rows={[["Phone", c.phone ?? "Not on file"], ["National ID", c.nationalId ?? "Not on file"], ["Identity check", <StatusPill key="k" value={c.kycStatus} />], ["Client since", dateLabel(c.createdAt)], ["Loan officer", who(c.officerId)], ["Collector", who(c.collectorId)], ["Total repaid", money(r.repaid)]]} /></div>
          <div className="stack-small"><h3 className="panel-title">Open loans</h3>{mine.filter((l) => l.status === "active" || l.status === "overdue").map((l) => <LoanCard key={l.id} loan={l} />)}{!mine.some((l) => l.status === "active" || l.status === "overdue") && <p className="signal-empty">No open loans.</p>}</div>
        </div>}
        {tab === "loans" && <div className="panel-pad stack-small">{mine.length ? mine.map((l) => <LoanCard key={l.id} loan={l} />) : <EmptyState title="No loans yet" detail="Loans appear here once an application is paid out." />}</div>}
        {tab === "repayments" && (paid.length ? <TableWrap><table className="data-table data-table-compact" data-testid="table-client-payments">
          <thead><tr><th>Receipt</th><th>Date</th><th>Loan</th><th>Method</th><th className="text-right">Amount</th><th>Status</th></tr></thead>
          <tbody>{paid.map((p) => <tr key={p.id}><td><button type="button" className="record-link" onClick={() => setReceipt(p.id)}>{p.ref}</button></td><td>{timeLabel(p.recordedAt)}</td><td>{p.loanRef}</td><td>{methodLabel(p.method)}</td><td className="font-data text-right">{money(p.amount)}</td><td><StatusPill value={p.status} /></td></tr>)}</tbody>
        </table></TableWrap> : <EmptyState title="No repayments yet" detail="Payments appear here as soon as they are recorded." />)}
        {tab === "documents" && <div className="panel-pad"><DocumentsTab record={r} api={api} /></div>}
        {tab === "security" && <div className="panel-pad"><SecurityTab record={r} api={api} /></div>}
        {tab === "messages" && (r.messages.length ? <ul className="simple-list">{r.messages.map((m) => <li key={m.id}><div className="row"><span className={`dot fill-${m.status === "sent" ? "success" : "danger"}`} /><div><strong className="wrap">{m.body}</strong><small>{m.channel === "sms" ? "SMS" : "WhatsApp"} · {m.error ?? "Sent"}</small></div><small>{timeLabel(m.at)}</small></div></li>)}</ul> : <EmptyState title="No messages yet" detail="Reminders sent from Messages appear here." action={<Link to="/messages" className="button button-outline">Write a message</Link>} />)}
        {tab === "activity" && <Trail items={r.activity} />}
      </section>
      {receipt && <ReceiptModal paymentId={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}
export const ClientRecordPage = ({ clientId }: { clientId: string }) => <Guard capability="clientRecord" title="Client" what="The full client record"><ClientRecordView clientId={clientId} /></Guard>;

function DocumentsTab({ record, api }: { record: ClientRecord; api: NoticeApi }) {
  const { can, me } = useRoles();
  const directory = useQuery(directoryQuery);
  const add = useRun(actions.addDocument, api), review = useRun(actions.reviewDocument, api);
  const blank = { kind: "LC1 letter", number: "", file: "", expires: "" };
  const [form, setForm] = useState(blank);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [fileKey, setFileKey] = useState(0);
  return (
    <div className="split-grid">
      <div className="stack-small"><h3 className="panel-title">Identity check</h3><KycPanel client={record.client} api={api} />
        {can("submitKyc") && <><h3 className="panel-title">Add a supporting document</h3>
          <form className="inline-form" onSubmit={(e) => { e.preventDefault(); add.run({ clientId: record.client.id, kind: form.kind, number: form.number, fileName: form.file || null, expiresOn: form.expires || null }, "Document added for checking.", () => { setForm(blank); setFileKey((k) => k + 1); }); }}>
            <Field label="Kind"><select value={form.kind} onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}><option>LC1 letter</option><option>Utility bill</option><option>Business licence</option><option>Client photo</option><option>Bank statement</option></select></Field>
            <Field label="Number"><input value={form.number} onChange={(e) => setForm((f) => ({ ...f, number: e.target.value }))} data-testid="input-doc-number" /></Field>
            <Field label="Photo or scan"><input key={fileKey} type="file" accept="image/*,.pdf" onChange={(e) => setForm((f) => ({ ...f, file: e.target.files?.[0]?.name ?? "" }))} data-testid="input-doc-file" /><small className="field-hint">Demo data keeps the file name only.</small></Field>
            <Field label="Expiry date (optional)"><input type="date" value={form.expires} onChange={(e) => setForm((f) => ({ ...f, expires: e.target.value }))} /></Field>
            <button className="button button-small button-primary" disabled={add.pending || (!form.number.trim() && !form.file)} data-testid="button-add-document">Add document</button>
          </form></>}
      </div>
      <div className="stack-small"><h3 className="panel-title">On file</h3>
        {record.documents.length ? record.documents.map((d) => (
          <div className="drawer-loan" key={d.id} data-testid={`document-${d.kind}`}>
            <div className="drawer-loan-top"><strong>{d.kind}</strong><StatusPill value={d.status} /></div>
            <span className="mono-sub">{[d.number, d.fileName].filter(Boolean).join(" · ") || "No number"}</span>
            <span className="field-hint">Added {dateLabel(d.uploadedAt)} by {directory.data?.[d.uploadedBy ?? ""] ?? "staff"}{d.expiresOn ? ` · expires ${dateLabel(d.expiresOn)}` : ""}</span>
            {d.note && <span>Note: {d.note}</span>}
            {!d.identity && d.status === "submitted" && can("decideKyc") && (d.uploadedBy === me?.userId ? <span className="field-hint">You added this, so someone else must check it.</span> : <span className="row-actions row-actions-start"><button className="button button-small button-primary" disabled={review.pending} onClick={() => review.run({ id: d.id, approve: true, note: "" }, `${d.kind} accepted.`)}><Check size={14} /> Accept</button><button className="button button-small button-ghost" onClick={() => setRejecting(d.id)}>Reject</button></span>)}
          </div>
        )) : <p className="signal-empty">No documents yet.</p>}
      </div>
      {rejecting && <ReasonModal title="Reject document" eyebrow={record.client.externalRef} label="Reason" confirm="Reject" pending={review.pending} api={api} onClose={() => setRejecting(null)} onSubmit={(note) => review.run({ id: rejecting, approve: false, note }, "Document rejected.", () => setRejecting(null))} />}
    </div>
  );
}

function SecurityTab({ record, api }: { record: ClientRecord; api: NoticeApi }) {
  const { can } = useRoles();
  const addG = useRun(actions.addGuarantor, api), setG = useRun(actions.setGuarantor, api), addC = useRun(actions.addCollateral, api), release = useRun(actions.releaseCollateral, api);
  const [g, setGForm] = useState({ name: "", relationship: "", phone: "" });
  const [c, setC] = useState({ kind: "Motorcycle", description: "", value: "" });
  const edit = can("manageSecurity"), id = record.client.id;
  return (
    <div className="split-grid">
      <div className="stack-small"><h3 className="panel-title">Guarantors</h3>
        {record.guarantors.map((x) => <div className="drawer-loan" key={x.id}><div className="drawer-loan-top"><strong>{x.name}</strong><StatusPill value={x.status} /></div><span className="mono-sub">{x.relationship} · {x.phone}</span>{edit && <span className="row-actions row-actions-start">{x.status === "pending" && <button className="button button-small button-primary" disabled={setG.pending} onClick={() => setG.run({ id: x.id, action: "confirm" }, `${x.name} confirmed as guarantor.`)}>Confirm</button>}<button className="button button-small button-ghost" disabled={setG.pending} onClick={() => setG.run({ id: x.id, action: "remove" }, `${x.name} was removed.`)}>Remove</button></span>}</div>)}
        {!record.guarantors.length && <p className="signal-empty">No guarantors yet.</p>}
        {edit && <form className="inline-form" onSubmit={(e) => { e.preventDefault(); addG.run({ clientId: id, ...g }, `${g.name} added.`, () => setGForm({ name: "", relationship: "", phone: "" })); }}>
          <Field label="Name"><input required minLength={2} value={g.name} onChange={(e) => setGForm((f) => ({ ...f, name: e.target.value }))} data-testid="input-guarantor-name" /></Field>
          <Field label="Relationship"><input required minLength={2} value={g.relationship} onChange={(e) => setGForm((f) => ({ ...f, relationship: e.target.value }))} data-testid="input-guarantor-relationship" /></Field>
          <Field label="Phone"><PhoneInput required value={g.phone} onChange={(phone) => setGForm((f) => ({ ...f, phone }))} data-testid="input-guarantor-phone" /></Field>
          <button className="button button-small button-outline" disabled={addG.pending} data-testid="button-add-guarantor"><Plus size={14} /> Add guarantor</button>
        </form>}
      </div>
      <div className="stack-small"><h3 className="panel-title">Collateral</h3>
        {record.collateral.map((x) => <div className="drawer-loan" key={x.id}><div className="drawer-loan-top"><strong>{x.description}</strong><StatusPill value={x.status} /></div><span className="mono-sub">{x.kind} · valued at {money(x.value)}</span>{x.status === "held" && can("decideKyc") && <span className="row-actions row-actions-start"><button className="button button-small button-ghost" disabled={release.pending} onClick={() => release.run(x.id, "Collateral released to the client.")}>Release</button></span>}</div>)}
        {!record.collateral.length && <p className="signal-empty">No collateral held.</p>}
        {edit && <form className="inline-form" onSubmit={(e) => { e.preventDefault(); addC.run({ clientId: id, kind: c.kind, description: c.description, value: Number(c.value) }, "Collateral recorded.", () => setC({ kind: "Motorcycle", description: "", value: "" })); }}>
          <Field label="Kind"><select value={c.kind} onChange={(e) => setC((f) => ({ ...f, kind: e.target.value }))}><option>Motorcycle</option><option>Shop stock</option><option>Household item</option><option>Land document</option></select></Field>
          <Field label="Description"><input required minLength={3} value={c.description} onChange={(e) => setC((f) => ({ ...f, description: e.target.value }))} data-testid="input-collateral-description" /></Field>
          <Field label="Value (UGX)"><AmountInput required value={c.value} onChange={(v0) => setC((f) => ({ ...f, value: v0 }))} data-testid="input-collateral-value" /></Field>
          <button className="button button-small button-outline" disabled={addC.pending} data-testid="button-add-collateral"><Plus size={14} /> Add collateral</button>
        </form>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Application record
export function QuoteTable({ quote }: { quote: Quote }) {
  return <TableWrap><table className="data-table data-table-compact" data-testid="table-quote"><thead><tr><th>#</th><th>Due</th><th className="text-right">Principal</th><th className="text-right">Interest</th><th className="text-right">Instalment</th><th className="text-right">Left after</th></tr></thead><tbody>{quote.schedule.map((s) => <tr key={s.seq}><td>{s.seq}</td><td>{dateLabel(s.dueOn)}</td><td className="font-data text-right">{money(s.principal)}</td><td className="font-data text-right">{money(s.interest)}</td><td className="font-data text-right">{money(s.total)}</td><td className="font-data text-right">{money(s.balance)}</td></tr>)}</tbody></table></TableWrap>;
}
function RiskForm({ record, api }: { record: ApplicationRecord; api: NoticeApi }) {
  const save = useRun(actions.saveRisk, api);
  const old = record.risk;
  const [f, setF] = useState({ income: String(old?.monthlyIncome ?? ""), expenses: String(old?.monthlyExpenses ?? ""), debt: String(old?.otherDebt ?? "0"), score: old?.score ?? 0, note: old?.note ?? "" });
  const num = (key: "income" | "expenses" | "debt", label: string) => <Field label={label}><AmountInput  required value={f[key]} onChange={(v0) => setF((v) => ({ ...v, [key]: v0 }))} data-testid={`input-risk-${key}`} /></Field>;
  return (
    <form className="inline-form" onSubmit={(e) => { e.preventDefault(); save.run({ applicationId: record.application.id, monthlyIncome: Number(f.income), monthlyExpenses: Number(f.expenses), otherDebt: Number(f.debt), score: f.score, note: f.note }, "Risk check saved."); }}>
      <div className="form-grid">{num("income", "Monthly income (UGX)")}{num("expenses", "Monthly expenses (UGX)")}{num("debt", "Other loan payments (UGX)")}
        <Field label="Score"><select value={f.score} onChange={(e) => setF((v) => ({ ...v, score: Number(e.target.value) }))} required data-testid="select-risk-score"><option value={0}>Choose</option><option value={1}>1 · Very weak</option><option value={2}>2 · Weak</option><option value={3}>3 · Fair</option><option value={4}>4 · Good</option><option value={5}>5 · Strong</option></select></Field></div>
      <Field label="What you checked"><input required minLength={3} value={f.note} onChange={(e) => setF((v) => ({ ...v, note: e.target.value }))} data-testid="input-risk-note" /></Field>
      <button className="button button-small button-primary" disabled={save.pending || f.score === 0} data-testid="button-save-risk">Save risk check</button>
    </form>
  );
}
function ApplicationRecordView({ applicationId }: { applicationId: string }) {
  const { can } = useRoles();
  const api = useNotice();
  const record = useQuery(applicationRecordQuery(applicationId));
  const back = <BackLink to="/applications" label="Applications" />;
  if (record.isError) return <Problem error={record.error} retry={() => record.refetch()} back={back} />;
  const r = record.data;
  if (!r) return <Loading />;
  const a = r.application, reached = (list: string[]) => list.includes(a.status), closed = a.status === "declined";
  const steps = [
    { label: "Submitted", done: a.status !== "draft" }, { label: "Identity", done: a.clientKyc === "verified" }, { label: "Risk check", done: r.risk !== null },
    { label: closed ? "Declined" : "Decision", done: reached(["approved", "disbursed", "declined"]), bad: closed }, { label: "Payout", done: a.status === "disbursed" },
  ];
  const assess = can("assessRisk") && reached(["submitted", "under_review"]);
  return (
    <div className="content-stack">
      {back}
      <RecordHead name={a.clientName} status={a.status} sub={<>{a.ref} · {a.productName}</>}><ApplicationActions application={a} api={api} />{r.loanId && <Link to="/loans/$loanId" params={{ loanId: r.loanId }} className="button button-outline">Open loan</Link>}</RecordHead>
      <Notice api={api} />
      <ol className="steps" data-testid="application-steps">{steps.map((s) => <li key={s.label} className={s.bad ? "step-bad" : s.done ? "step-done" : ""}><span>{s.done && <Check size={13} />}</span>{s.label}</li>)}</ol>
      <StatRow items={[{ label: "requested", value: money(a.requestedAmount), tone: "info" }, { label: "to repay", value: money(r.quote.totalToRepay) }, { label: "instalment", value: money(r.quote.schedule[0]?.total) }, { label: "share of spare income", value: r.risk?.instalmentShare != null ? `${r.risk.instalmentShare}%` : "—", tone: r.risk?.instalmentShare == null ? "warning" : r.risk.instalmentShare > 50 ? "danger" : "success" }]} />
      <div className="insight-grid">
        <section className="panel panel-pad stack-small"><h3 className="panel-title">Application</h3>
          <Details rows={[["Client", <Link key="c" to="/clients/$clientId" params={{ clientId: a.clientId }} className="record-link">{a.clientName}</Link>], ["Identity check", <StatusPill key="k" value={a.clientKyc} />], ["What it is for", a.purpose ?? "Not stated"], ["Created", timeLabel(a.createdAt)], ...(a.decisionReason ? [["Decision note", a.decisionReason] as [string, React.ReactNode]] : [])]} />
        </section>
        <section className="panel panel-pad stack-small" data-testid="risk-panel"><h3 className="panel-title">Risk check</h3>
          {r.risk && !assess && <Details rows={[["Score", `${r.risk.score} of 5`], ["Monthly income", money(r.risk.monthlyIncome)], ["Monthly expenses", money(r.risk.monthlyExpenses)], ["Other loan payments", money(r.risk.otherDebt)], ["Note", r.risk.note]]} />}
          {assess ? <RiskForm key={r.risk?.at ?? "new"} record={r} api={api} /> : !r.risk && <p className="signal-empty">{a.status === "draft" ? "Submit the application first." : "No risk check recorded."}</p>}
        </section>
      </div>
      <section className="panel"><h3 className="panel-title panel-title-pad">Repayment plan if paid out today</h3><QuoteTable quote={r.quote} /><p className="panel-note">Illustrative until agreed with Upfund's own records.</p></section>
      <section className="panel"><h3 className="panel-title panel-title-pad">History</h3><Trail items={r.timeline} /></section>
    </div>
  );
}
export const ApplicationRecordPage = ({ applicationId }: { applicationId: string }) => <Guard capability="risk" title="Application" what="The full application record"><ApplicationRecordView applicationId={applicationId} /></Guard>;

// ---------------------------------------------------------------- Payment history
export function PaymentsPage() {
  const { search: f, set } = useListState();
  const summary = useQuery(summaryQuery), directory = useQuery(directoryQuery);
  const query = { q: f.q, status: f.status, method: f.method, from: f.from, to: f.to };
  const list = usePage("payments", query);
  const [receipt, setReceipt] = useState<string | null>(null);
  const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala" }).format(new Date(iso));
  const s = summary.data;
  return (
    <div className="content-stack">
      <PageIntro title="Payments" action={<ExportAll list="payments" query={query} name="payments" disabled={!list.total} head={["Receipt", "Date", "Client", "Loan", "Method", "Amount", "Principal", "Interest", "Penalties", "Status", "Recorded by"]} row={(p) => [p.ref, day(p.recordedAt), p.clientName, p.loanRef, methodLabel(p.method), p.amount, p.principal, p.interest, p.penalty, p.status, directory.data?.[p.recordedBy ?? ""]]} />} />
      {!s && <StatSkeleton count={3} failed={summary.isError} />}
      {s && <StatRow items={[{ label: "collected this month", value: compactMoney(s.collected_this_month), tone: "success", testId: "payments-month" }, { label: "in this list", value: list.result.data ? compactMoney(list.amount) : "—", tone: "info" }, { label: "not yet counted", value: s.unreconciled_count, sub: compactMoney(s.unreconciled_amount), tone: "warning", to: "/reconciliation" }]} />}
      <section className="panel">
        <div className="toolbar toolbar-wrap">
          <SearchField label="Search payments" placeholder="Search by receipt, client or loan reference" value={f.q ?? ""} onSearch={(q) => set({ q })} busy={list.searching} testId="input-search-payments" />
          <div className="filter-selects">
            <select aria-label="Method" value={f.method ?? ""} onChange={(e) => set({ method: e.target.value })}><option value="">Every method</option><option value="cash">Cash</option><option value="mobile_money">Mobile money</option></select>
            <select aria-label="Status" value={f.status ?? ""} onChange={(e) => set({ status: e.target.value })} data-testid="select-payment-status"><option value="">Every status</option><option value="posted">Posted</option><option value="reversed">Reversed</option></select>
            <label className="date-filter">From<input type="date" max={kampalaToday()} value={f.from ?? ""} onChange={(e) => set({ from: e.target.value })} /></label>
            <label className="date-filter">To<input type="date" max={kampalaToday()} value={f.to ?? ""} onChange={(e) => set({ to: e.target.value })} /></label>
          </div>
        </div>
        <Loadable query={list.rows} empty={f.q || f.status || f.method || f.from || f.to ? <NoMatch what="payment" clear={() => set({ q: undefined, status: undefined, method: undefined, from: undefined, to: undefined })} /> : <EmptyState title="No payments yet" detail="Payments appear here as soon as they are recorded." />}>
          {(rows) => <><TableWrap><table className="data-table" data-testid="table-all-payments">
            <thead><tr><th>Receipt</th><th>Client</th><th>Date</th><th>Method</th><th className="text-right">Amount</th><th>Status</th></tr></thead>
            <tbody>{rows.map((p) => <tr key={p.id} data-testid={`row-payment-${p.ref}`}><td>{has("clientRecord") ? <button type="button" className="record-link" onClick={() => setReceipt(p.id)}>{p.ref}</button> : <strong>{p.ref}</strong>}</td><td>{has("clientRecord") ? <Link to="/loans/$loanId" params={{ loanId: p.loanId }} className="record-link">{p.clientName}</Link> : <strong>{p.clientName}</strong>} <span className="mono-sub">{p.loanRef}</span></td><td>{timeLabel(p.recordedAt)}</td><td>{methodLabel(p.method)}</td><td className="font-data text-right">{money(p.amount)}</td><td><StatusPill value={p.status} /></td></tr>)}</tbody>
          </table></TableWrap>{list.pager}</>}
        </Loadable>
      </section>
      {receipt && <ReceiptModal paymentId={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}
