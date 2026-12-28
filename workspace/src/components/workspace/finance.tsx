import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, Loader2, Search, Upload } from "lucide-react";
import {
  actions, bankQuery, correctionsQuery, directoryQuery, financialsQuery, financeQuery, has, journalQuery, newRequestKey, pageQuery, productsQuery, quoteQuery,
  type BankLine, type Credit, type Financials, type Method, type MoneyAccount, type Refund,
} from "@/lib/workspace";
import {
  dateLabel, EmptyState, ErrorState, ExportButton, Guard, kampalaToday, Loadable, Modal, money, NoAccess, Notice, PageIntro, ReasonModal, Skeleton, StatRow, StatusPill, TableWrap, timeLabel,
  useNotice, usePaged, useRoles, useRule, useRun, useTab, type NoticeApi,
} from "./ui";
import { AmountInput, Field } from "./inputs";
import { Picker, SearchField } from "./lists";
import { AmountModal, QuoteTable, RecoveryButton } from "./records";
import { FinancePanel, ProductsPanel, useLedgerReviewed } from "./management";
import { MethodPicker } from "./workspace";

const LoanLink = ({ id, children }: { id: string; children: React.ReactNode }) => <Link to="/loans/$loanId" params={{ loanId: id }} className="record-link">{children}</Link>;

// ---------------------------------------------------------------- Loan products and calculator
export function ProductsPage() {
  const api = useNotice();
  const products = useQuery(productsQuery);
  const [productId, setProductId] = useState(""), [amount, setAmount] = useState("1000000"), [startOn, setStartOn] = useState(kampalaToday());
  const offered = (products.data ?? []).filter((p) => p.active), product = offered.find((p) => p.id === productId) ?? offered[0], value = Number(amount);
  const valid = product && Number.isInteger(value) && value >= product.minAmount && value <= product.maxAmount && startOn !== "";
  const quote = useQuery({ ...quoteQuery(product?.id ?? "", value, startOn), enabled: Boolean(valid) && has("quote"), placeholderData: keepPreviousData });
  const q = valid ? quote.data : undefined;
  return (
    <div className="content-stack">
      <PageIntro title="Loan products" />
      <Notice api={api} />
      <ProductsPanel api={api} />
      <section className="panel" data-testid="calculator">
        <div className="panel-heading"><div><span className="eyebrow">Calculator</span><h3>Repayment plan</h3></div></div>
        {!has("quote") ? <EmptyState title="Not available yet" detail="The calculator will work here once Upfund's own calculations are connected." /> : <>
          <form className="inline-form inline-form-three panel-pad" onSubmit={(e) => e.preventDefault()}>
            <Picker label="Product" placeholder="Search loan products" value={product?.id ?? ""} onChange={setProductId} options={offered.map((p) => ({ id: p.id, label: p.name, sub: `${p.installments} x ${p.cycleDays} days · ${p.monthlyRate}% a month` }))} testId="select-quote-product" />
            <Field label="Amount (UGX)"><AmountInput  value={amount} onChange={setAmount} aria-invalid={!valid} data-testid="input-quote-amount" /></Field>
            <Field label="Paid out on"><input type="date" value={startOn} onChange={(e) => setStartOn(e.target.value)} /></Field>
          </form>
          {product && !valid && <p className="field-error panel-pad-x" role="alert">{startOn ? `${product.name} allows ${money(product.minAmount)} to ${money(product.maxAmount)}.` : "Choose the payout date."}</p>}
          {quote.isError && valid ? <ErrorState onRetry={() => quote.refetch()} /> : q && <><div className="panel-pad"><StatRow items={[{ label: "client receives", value: money(q.paidOut), tone: "info" }, { label: "interest", value: money(q.interest) }, { label: "fee", value: money(q.fee) }, { label: "total to repay", value: money(q.totalToRepay), tone: "warning", testId: "quote-total" }]} /></div><QuoteTable quote={q} /></>}
          <p className="panel-note">Flat interest: amount x monthly rate x days ÷ 30. Illustrative until agreed with Upfund's own records.</p>
        </>}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- Corrections: reversals, write-offs, credit and refunds
const correctionTabs = [{ id: "reversals", label: "Reversals" }, { id: "writeoffs", label: "Write-offs" }, { id: "credit", label: "Credit and refunds" }] as const;
export const CorrectionsPage = () => <Guard capability="corrections" title="Corrections" what="The list of reversals, write-offs and refunds"><Corrections /></Guard>;
function Corrections() {
  const { can, me } = useRoles();
  const api = useNotice(), inner = useNotice();
  const data = useQuery(correctionsQuery), directory = useQuery(directoryQuery);
  const { tab, bar } = useTab(correctionTabs);
  const overdue = useQuery({ ...pageQuery("loans", { status: "overdue", minDays: 60, sort: "due", limit: 8 }), enabled: tab === "writeoffs" });
  const reverse = useRun(actions.reversePayment, api), refund = useRun(actions.requestRefund, inner);
  const [asking, setAsking] = useState<{ credit: Credit; key: string } | null>(null), [using, setUsing] = useState<{ credit: Credit; key: string } | null>(null), [deciding, setDeciding] = useState<{ refund: Refund; approve: boolean } | null>(null);
  const other = useRule("distinct_refund_decider");
  const who = (id: string | null) => (id ? directory.data?.[id] ?? "Staff" : "—");
  if (data.isError) return <div className="content-stack"><PageIntro title="Corrections" /><section className="panel"><ErrorState onRetry={() => data.refetch()} /></section></div>;
  const d = data.data;
  if (!d) return <div className="content-stack"><PageIntro title="Corrections" /><Skeleton className="h-24" /><Skeleton className="h-60" /></div>;
  const late = overdue.data?.rows ?? [];
  return (
    <div className="content-stack">
      <PageIntro title="Corrections" />
      <Notice api={api} />
      <StatRow items={[{ label: "reversals waiting", value: d.reversals.filter((r) => r.status === "waiting").length, tone: "warning" }, { label: "written off", value: money(d.writeOffs.reduce((s, w) => s + w.principal, 0)), tone: "danger", testId: "written-off-total" }, { label: "recovered", value: money(d.recoveries.reduce((s, r) => s + r.amount, 0)), tone: "success", testId: "recovered-total" }, { label: "client credit held", value: money(d.credits.reduce((s, c) => s + c.amount, 0)), tone: "info", testId: "credit-total" }]} />
      <section className="panel">
        {bar}
        {tab === "reversals" && (d.reversals.length ? <TableWrap><table className="data-table" data-testid="table-reversals"><thead><tr><th>Payment</th><th className="text-right">Amount</th><th>Reason</th><th>By</th><th>Status</th><th className="text-right">Action</th></tr></thead>
          <tbody>{d.reversals.map((r) => <tr key={r.id}><td><LoanLink id={r.loanId}>{r.clientName}</LoanLink> <span className="mono-sub">{r.paymentRef}</span></td><td className="font-data text-right">{money(r.amount)}</td><td className="wrap">{r.reason}</td><td>{who(r.requestedBy)} · {dateLabel(r.at)}</td><td><StatusPill value={r.status} /></td>
            <td className="text-right">{r.status === "waiting" && can("reversePayment") ? r.requestedBy === me?.userId ? <span className="muted-action">Needs another person</span> : <button className="button button-small button-primary" disabled={reverse.pending} onClick={() => reverse.run({ paymentId: r.paymentId, reason: r.reason, requestKey: newRequestKey() }, `${r.paymentRef} was reversed. The original entry is kept.`)}>Confirm</button> : <span className="muted-action">—</span>}</td></tr>)}</tbody></table></TableWrap>
          : <EmptyState title="No reversals" detail="To reverse a payment, open the loan and choose the payment." action={<Link to="/payments" className="button button-outline">See payments</Link>} />)}
        {tab === "writeoffs" && <>
          {d.writeOffs.length ? <TableWrap><table className="data-table" data-testid="table-writeoffs"><thead><tr><th>Loan</th><th className="text-right">Principal lost</th><th className="text-right">Recovered</th><th>Reason</th><th>Date</th><th className="text-right">Action</th></tr></thead>
            <tbody>{d.writeOffs.map((w) => <tr key={w.id}><td><LoanLink id={w.loanId}>{w.clientName}</LoanLink> <span className="mono-sub">{w.loanRef}</span></td><td className="font-data text-right">{money(w.principal)}</td><td className="font-data text-right">{money(w.recovered)}</td><td className="wrap">{w.reason}</td><td>{dateLabel(w.at)}</td><td className="text-right"><RecoveryButton small loan={{ id: w.loanId, ref: w.loanRef, clientName: w.clientName }} api={api} /></td></tr>)}</tbody></table></TableWrap> : <EmptyState title="Nothing written off" detail="An administrator can write off a loan from its record." />}
          {late.length > 0 && <><h3 className="panel-title panel-title-pad">More than 60 days overdue</h3><ul className="simple-list">{late.map((l) => <li key={l.id}><Link to="/loans/$loanId" params={{ loanId: l.id }}><span className="dot fill-danger" /><div><strong>{l.clientName}</strong><small>{l.ref} · {l.daysOverdue} days overdue</small></div><b>{money(l.totalOutstanding)}</b></Link></li>)}</ul></>}
        </>}
        {tab === "credit" && <>
          {d.credits.length ? <TableWrap><table className="data-table" data-testid="table-credits"><thead><tr><th>Client</th><th className="text-right">Credit</th><th className="text-right">In refunds</th><th className="text-right">Action</th></tr></thead>
            <tbody>{d.credits.map((c) => <tr key={c.loanId}><td><LoanLink id={c.loanId}>{c.clientName}</LoanLink> <span className="mono-sub">{c.loanRef}</span></td><td className="font-data text-right">{money(c.amount)}</td><td className="font-data text-right">{money(c.held)}</td><td className="text-right"><span className="row-actions">{can("requestRefund") && c.amount > c.held && <button className="button button-small button-outline" onClick={() => { inner.clear(); setAsking({ credit: c, key: newRequestKey() }); }} data-testid={`button-refund-${c.loanRef}`}>Refund</button>}{can("decideRefund") && c.amount > c.held && <button className="button button-small button-outline" onClick={() => { inner.clear(); setUsing({ credit: c, key: newRequestKey() }); }}>Use on a loan</button>}</span></td></tr>)}</tbody></table></TableWrap> : <EmptyState title="No client credit" detail="Credit appears when a payment above what is owed is accepted. That rule is in Settings." />}
          <h3 className="panel-title panel-title-pad">Refunds</h3>
          {d.refunds.length ? <TableWrap><table className="data-table" data-testid="table-refunds"><thead><tr><th>Refund</th><th className="text-right">Amount</th><th>Reason</th><th>Asked by</th><th>Status</th><th className="text-right">Action</th></tr></thead>
            <tbody>{d.refunds.map((r) => <tr key={r.id}><td><strong>{r.clientName}</strong> <span className="mono-sub">{r.ref}</span></td><td className="font-data text-right">{money(r.amount)}</td><td className="wrap">{r.reason}</td><td>{who(r.requestedBy)}</td><td><StatusPill value={r.status} /></td><td className="text-right">{r.status === "requested" && can("decideRefund") ? other && r.requestedBy === me?.userId ? <span className="muted-action">Needs another person</span> : <span className="row-actions"><button className="button button-small button-primary" onClick={() => { inner.clear(); setDeciding({ refund: r, approve: true }); }} data-testid={`button-pay-refund-${r.ref}`}>Pay</button><button className="button button-small button-ghost" onClick={() => { inner.clear(); setDeciding({ refund: r, approve: false }); }}>Reject</button></span> : <span className="muted-action">{r.reference ?? "—"}</span>}</td></tr>)}</tbody></table></TableWrap> : <p className="list-empty">No refunds yet</p>}
        </>}
      </section>
      {asking && <AmountModal title="Ask for a refund" eyebrow={asking.credit.loanRef} summary="Free credit" most={asking.credit.amount - asking.credit.held} confirm="Ask for refund" reason="Reason" withMethod={false} pending={refund.pending} api={inner} onClose={() => setAsking(null)} onSubmit={(x) => refund.run({ loanId: asking.credit.loanId, amount: x.amount, reason: x.reason, requestKey: asking.key }, "", () => { api.ok("Refund asked for. Someone else must decide it."); setAsking(null); })} />}
      {using && <UseCreditModal credit={using.credit} requestKey={using.key} onClose={() => setUsing(null)} pageNotice={api} />}
      {deciding && <RefundModal refund={deciding.refund} approve={deciding.approve} onClose={() => setDeciding(null)} pageNotice={api} />}
    </div>
  );
}
function UseCreditModal({ credit, requestKey, onClose, pageNotice }: { credit: Credit; requestKey: string; onClose: () => void; pageNotice: NoticeApi }) {
  const api = useNotice(), run = useRun(actions.applyCredit, api), loans = useQuery(pageQuery("loans", { clientId: credit.clientId, status: "open", limit: 50 }));
  const targets = (loans.data?.rows ?? []).filter((l) => l.id !== credit.loanId);
  const [picked, setTo] = useState(""), to = picked || (targets[0]?.id ?? "");
  const loan = targets.find((l) => l.id === to), amount = Math.min(credit.amount - credit.held, loan?.totalOutstanding ?? 0);
  return <Modal title="Use credit on a loan" eyebrow={credit.clientName} onClose={onClose} api={api}><form className="modal-form" onSubmit={(e) => { e.preventDefault(); run.run({ fromLoanId: credit.loanId, toLoanId: to, amount, requestKey }, "", () => { pageNotice.ok(`${money(amount)} of credit was used on ${loan?.ref}.`); onClose(); }); }}><Field label="Loan"><select value={to} onChange={(e) => setTo(e.target.value)}>{targets.map((l) => <option key={l.id} value={l.id}>{l.ref} · {money(l.totalOutstanding)} owed</option>)}</select></Field>{loans.data && !targets.length && <p className="field-hint">{credit.clientName} has no other open loan to use this on.</p>}<div className="summary-line"><span>Credit to use</span><b>{money(amount)}</b></div><div className="modal-actions"><button type="button" className="button button-ghost" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={run.pending || amount <= 0}>Use credit</button></div></form></Modal>;
}
function RefundModal({ refund, approve, onClose, pageNotice }: { refund: Refund; approve: boolean; onClose: () => void; pageNotice: NoticeApi }) {
  const api = useNotice(), run = useRun(actions.decideRefund, api);
  const [requestKey] = useState(newRequestKey), [method, setMethod] = useState<Method>("mobile_money"), [text, setText] = useState("");
  return <Modal title={approve ? "Pay refund" : "Reject refund"} eyebrow={refund.ref} onClose={onClose} api={api}><form className="modal-form" onSubmit={(e) => { e.preventDefault(); run.run({ id: refund.id, approve, method, reference: approve ? text : "", note: approve ? "" : text, requestKey }, "", () => { pageNotice.ok(approve ? `${money(refund.amount)} refunded to ${refund.clientName}.` : "Refund rejected. The credit stays with the client."); onClose(); }); }}><div className="summary-line"><span>{refund.clientName}</span><b>{money(refund.amount)}</b></div>{approve && <MethodPicker method={method} onChange={setMethod} />}<Field label={approve ? "Refund reference" : "Reason"}><input required minLength={3} value={text} onChange={(e) => setText(e.target.value)} data-testid="input-refund-text" /></Field><div className="modal-actions"><button type="button" className="button button-ghost" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={run.pending || text.trim().length < 3} data-testid="button-confirm-refund">{run.pending && <Loader2 className="spin" size={15} />} {approve ? "Pay refund" : "Reject"}</button></div></form></Modal>;
}

// ---------------------------------------------------------------- Bank and mobile money
export function BankPanel() {
  const { can } = useRoles();
  const api = useNotice();
  const bank = useQuery({ ...bankQuery, enabled: can("manageBank") });
  const match = useRun(actions.matchBankLine, api), undo = useRun(actions.unmatchBankLine, api), explain = useRun(actions.explainBankLine, api);
  const [show, setShow] = useState("open"), [account, setAccount] = useState("all"), [explaining, setExplaining] = useState<BankLine | null>(null), [matching, setMatching] = useState<BankLine | null>(null), [modal, setModal] = useState<"import" | "move" | null>(null);
  const rows = useMemo(() => (bank.data?.lines ?? []).filter((l) => (show === "all" || l.status === "unmatched") && (account === "all" || l.account === account)), [bank.data, show, account]);
  const { shown, more } = usePaged(rows);
  if (!can("manageBank")) return <section className="panel"><NoAccess what="Bank and mobile money" /></section>;
  if (bank.isError) return <section className="panel"><ErrorState onRetry={() => bank.refetch()} /></section>;
  const b = bank.data;
  if (!b) return <><Skeleton className="h-24" /><Skeleton className="h-60" /></>;
  const name = (code: string) => b.accounts.find((a) => a.code === code)?.name ?? code;
  return (
    <>
      <Notice api={api} />
      <StatRow items={b.accounts.map((a) => ({ label: a.name, value: money(a.ledger), sub: a.statement === null ? "in the ledger" : `Statement ${money(a.statement)} · difference ${money(a.difference)}`, tone: a.difference === null ? "info" as const : a.difference === 0 ? "success" as const : "warning" as const, testId: `account-${a.code}` }))} />
      <section className="panel">
        <div className="toolbar toolbar-wrap">
          <div className="filter-tabs">{[["open", "To match"], ["all", "All lines"]].map(([v, label]) => <button key={v} className={`filter-tab ${show === v ? "filter-tab-active" : ""}`} aria-pressed={show === v} onClick={() => setShow(v ?? "open")}>{label}</button>)}</div>
          <div className="filter-selects"><select aria-label="Account" value={account} onChange={(e) => setAccount(e.target.value)}><option value="all">Both accounts</option><option value="1010">Mobile money</option><option value="1020">Bank</option></select>
            <button className="button button-outline" onClick={() => setModal("move")} data-testid="button-transfer">Move money</button><button className="button button-primary" onClick={() => setModal("import")} data-testid="button-import-lines"><Upload size={15} /> Add statement</button></div>
        </div>
        {rows.length ? <><TableWrap><table className="data-table" data-testid="table-bank"><thead><tr><th>Statement line</th><th>Account</th><th>Date</th><th className="text-right">Amount</th><th>Status</th><th className="text-right">Action</th></tr></thead>
          <tbody>{shown.map((l) => <tr key={l.id} data-testid={`bank-line-${l.id}`}><td><strong>{l.text}</strong></td><td>{name(l.account)}</td><td>{dateLabel(l.date)}</td><td className="font-data text-right">{money(l.amount)}</td><td><StatusPill value={l.status} /></td>
            <td className="text-right">{l.status === "unmatched" ? <span className="row-actions">{l.suggestion && <button className="button button-small button-primary" disabled={match.pending} onClick={() => match.run({ id: l.id, entryRef: l.suggestion ?? "" }, `Matched to ${l.suggestion}.`)} data-testid={`button-match-${l.id}`}><Check size={14} /> {l.suggestion}</button>}<button className="button button-small button-outline" onClick={() => { api.clear(); setMatching(l); }}>Find</button><button className="button button-small button-ghost" onClick={() => { api.clear(); setExplaining(l); }} data-testid={`button-explain-${l.id}`}>Explain</button></span> : <span className="row-actions"><span className="muted-action">{l.entryRef ?? l.note}</span><button className="button button-small button-ghost" disabled={undo.pending} onClick={() => undo.run(l.id, "Match undone.")}>Undo</button></span>}</td></tr>)}</tbody></table></TableWrap>{more}</> : <EmptyState title="Everything is matched" detail="Add the next statement to keep going." />}
      </section>
      {b.entries.length > 0 && <section className="panel list-card"><h3 className="panel-title panel-title-pad">In the ledger, not on a statement</h3><ul className="simple-list">{b.entries.slice(0, 12).map((e) => <li key={`${e.ref}-${e.account}`}><div className="row"><span className="dot fill-warning" /><div><strong>{e.text}</strong><small>{e.ref} · {name(e.account)} · {dateLabel(e.date)}</small></div><b>{money(e.amount)}</b></div></li>)}</ul></section>}
      {explaining && <ReasonModal title="Explain this line" eyebrow={money(explaining.amount)} label="What it is" confirm="Save" pending={explain.pending} api={api} onClose={() => setExplaining(null)} onSubmit={(note) => explain.run({ id: explaining.id, note }, "Explained. It still counts as a difference until the ledger records it.", () => setExplaining(null))} />}
      {matching && <Modal title="Find the ledger entry" eyebrow={`${matching.text} · ${money(matching.amount)}`} onClose={() => setMatching(null)} api={api}><div className="modal-form">{b.entries.filter((e) => e.account === matching.account && e.amount === matching.amount).map((e) => <button key={e.ref} type="button" className="method-option" disabled={match.pending} onClick={() => match.run({ id: matching.id, entryRef: e.ref }, `Matched to ${e.ref}.`, () => setMatching(null))}><Check size={17} /><span>{e.text}</span><small>{e.ref} · {dateLabel(e.date)}</small></button>)}{!b.entries.some((e) => e.account === matching.account && e.amount === matching.amount) && <EmptyState title="No entry with this amount" detail="Explain the line, or record the missing payment first." />}</div></Modal>}
      {modal === "import" && <ImportModal onClose={() => setModal(null)} pageNotice={api} />}
      {modal === "move" && <TransferModal accounts={b.accounts} onClose={() => setModal(null)} pageNotice={api} />}
    </>
  );
}
/** Reads "date,description,amount" rows, quoted or not. */
export function parseStatement(text: string): { lines: { date: string; text: string; amount: number }[]; bad: number } {
  const lines: { date: string; text: string; amount: number }[] = []; let bad = 0;
  text.split(/\r?\n/).map((l) => l.replace(/^\uFEFF/, "").trim()).filter(Boolean).forEach((row, i) => {
    const cells: string[] = []; let cell = "", quoted = false;
    for (let k = 0; k < row.length; k += 1) { const ch = row[k]; if (quoted) { if (ch === '"') { if (row[k + 1] === '"') { cell += '"'; k += 1; } else quoted = false; } else cell += ch; } else if (ch === '"') quoted = true; else if (ch === ",") { cells.push(cell); cell = ""; } else cell += ch; }
    cells.push(cell);
    const [date = "", what = "", raw = ""] = cells.map((c) => c.trim()), amount = Number(raw.replace(/[,\s]|UGX/gi, ""));
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && what && raw && Number.isInteger(amount) && amount !== 0) lines.push({ date, text: what, amount }); else if (i > 0 || /^\d/.test(date)) bad += 1;
  });
  return { lines, bad };
}
function ImportModal({ onClose, pageNotice }: { onClose: () => void; pageNotice: NoticeApi }) {
  const api = useNotice(), run = useRun(actions.importBankLines, api);
  const [account, setAccount] = useState<"1010" | "1020">("1010"), [text, setText] = useState(""), parsed = parseStatement(text);
  return <Modal title="Add a statement" eyebrow="Bank and mobile money" onClose={onClose} api={api}><form className="modal-form" onSubmit={(e) => { e.preventDefault(); run.run({ account, lines: parsed.lines }, (r) => { pageNotice.ok(`${r.added} added${r.skipped ? `, ${r.skipped} already there` : ""}.`); return ""; }, onClose); }}>
    <Field label="Account"><select value={account} onChange={(e) => setAccount(e.target.value as "1010" | "1020")}><option value="1010">Mobile money</option><option value="1020">Bank</option></select></Field>
    <Field label="File"><input type="file" accept=".csv,text/csv,text/plain" onChange={async (e) => { const file = e.target.files?.[0]; if (file) setText(await file.text()); }} /></Field>
    <Field label="Or paste the lines"><textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={"2026-12-20,Received from client,150000"} data-testid="input-statement" /></Field>
    <p className={parsed.bad ? "field-error" : "field-hint"}>{text ? `${parsed.lines.length} ready${parsed.bad ? `, ${parsed.bad} could not be read` : ""}.` : "Each line: date (YYYY-MM-DD), description, amount. Money out is negative."}</p>
    <div className="modal-actions"><button type="button" className="button button-ghost" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={run.pending || !parsed.lines.length || parsed.bad > 0} data-testid="button-save-lines">Add {parsed.lines.length || ""} lines</button></div></form></Modal>;
}
function TransferModal({ accounts, onClose, pageNotice }: { accounts: { code: MoneyAccount; name: string; ledger: number }[]; onClose: () => void; pageNotice: NoticeApi }) {
  const api = useNotice(), run = useRun(actions.recordTransfer, api);
  const [requestKey] = useState(newRequestKey), [f, setF] = useState({ from: "1000" as MoneyAccount, to: "1020" as MoneyAccount, amount: "", reference: "" });
  const value = Number(f.amount), have = accounts.find((a) => a.code === f.from)?.ledger ?? 0;
  const pick = (k: "from" | "to", label: string) => <Field label={label}><select value={f[k]} onChange={(e) => setF((v) => ({ ...v, [k]: e.target.value as MoneyAccount }))}>{accounts.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}</select></Field>;
  return <Modal title="Move money" eyebrow="Between accounts" onClose={onClose} api={api}><form className="modal-form" onSubmit={(e) => { e.preventDefault(); run.run({ from: f.from, to: f.to, amount: value, reference: f.reference, requestKey }, "", () => { pageNotice.ok(`${money(value)} moved.`); onClose(); }); }}>{pick("from", "From")}{pick("to", "To")}<div className="summary-line"><span>Available</span><b>{money(have)}</b></div><Field label="Amount"><div className="input-prefix"><span>UGX</span><AmountInput required value={f.amount} onChange={(v0) => setF((v) => ({ ...v, amount: v0 }))} data-testid="input-transfer-amount" /></div></Field><Field label="Deposit or transfer reference"><input required minLength={3} value={f.reference} onChange={(e) => setF((v) => ({ ...v, reference: e.target.value }))} data-testid="input-transfer-reference" /></Field><div className="modal-actions"><button type="button" className="button button-ghost" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={run.pending || value <= 0 || value > have || f.from === f.to || f.reference.trim().length < 3} data-testid="button-save-transfer">Move money</button></div></form></Modal>;
}

// ---------------------------------------------------------------- Accounting
const allAccountingTabs = [{ id: "balance", label: "Trial balance" }, { id: "journal", label: "Journal" }, { id: "statements", label: "Statements" }] as const;
export function AccountingPage() {
  const { can } = useRoles();
  const reviewed = useLedgerReviewed();
  const { tab, bar } = useTab(has("accounting") ? allAccountingTabs : allAccountingTabs.slice(0, 2));
  if (!can("viewFinance")) return <div className="content-stack"><PageIntro title="Accounting" /><section className="panel"><NoAccess what="Accounting" /></section></div>;
  return <div className="content-stack"><PageIntro title="Accounting" />{bar}{tab === "balance" ? <BalanceTab reviewed={reviewed} /> : tab === "journal" ? <JournalTab /> : <StatementsTab />}</div>;
}
function BalanceTab({ reviewed }: { reviewed: boolean }) {
  const finance = useQuery(financeQuery), f = finance.data;
  return <>{f && <StatRow items={[{ label: "total debit", value: money(f.total_debit), testId: "total-debit" }, { label: "total credit", value: money(f.total_credit) }, { label: "ledger against loans", value: money(f.portfolio_difference), tone: f.portfolio_difference === 0 ? "success" : "danger", testId: "ledger-difference" }]} />}<FinancePanel reviewed={reviewed} /></>;
}
function JournalTab() {
  const journal = useQuery(journalQuery), directory = useQuery(directoryQuery);
  const [f, setF] = useState({ search: "", account: "all", from: "", to: "" });
  const accounts = [...new Map((journal.data ?? []).map((l) => [l.accountCode, l.accountName])).entries()].sort();
  const rows = useMemo(() => { const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala" }).format(new Date(iso)); return (journal.data ?? []).filter((l) => `${l.ref} ${l.memo} ${l.sourceRef ?? ""}`.toLowerCase().includes(f.search.toLowerCase()) && (f.account === "all" || l.accountCode === f.account) && (!f.from || day(l.createdAt) >= f.from) && (!f.to || day(l.createdAt) <= f.to)); }, [journal.data, f]);
  const { shown, more } = usePaged(rows, 40), debit = rows.reduce((s, l) => s + l.debit, 0), credit = rows.reduce((s, l) => s + l.credit, 0);
  return (
    <section className="panel" data-testid="journal">
      <div className="toolbar toolbar-wrap"><SearchField label="Search journal" placeholder="Search by entry, receipt or client" value={f.search} onSearch={(search) => setF((v) => ({ ...v, search }))} testId="input-search-journal" />
        <div className="filter-selects"><select aria-label="Account" value={f.account} onChange={(e) => setF((v) => ({ ...v, account: e.target.value }))} data-testid="select-journal-account"><option value="all">Every account</option>{accounts.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select><label className="date-filter">From<input type="date" value={f.from} onChange={(e) => setF((v) => ({ ...v, from: e.target.value }))} /></label><label className="date-filter">To<input type="date" value={f.to} onChange={(e) => setF((v) => ({ ...v, to: e.target.value }))} /></label>
          <ExportButton name="journal" disabled={!rows.length} head={["Entry", "Date", "Description", "Source", "Account", "Debit", "Credit", "By"]} rows={() => rows.map((l) => [l.ref, l.createdAt, l.memo, l.sourceRef, `${l.accountCode} ${l.accountName}`, l.debit, l.credit, directory.data?.[l.by ?? ""]])} /></div></div>
      <Loadable query={{ ...journal, data: journal.data ? rows : undefined } as typeof journal} empty={<EmptyState title="No entries found" detail="Try other dates or clear the search." />}>{() => <>
        <p className="panel-note panel-note-top">{rows.length} lines · debit {money(debit)} · credit {money(credit)}{f.account !== "all" ? ` · balance ${money(debit - credit)}` : ""}</p>
        <TableWrap><table className="data-table data-table-compact" data-testid="table-journal-full"><thead><tr><th>Entry</th><th>When</th><th>Account</th><th>By</th><th className="text-right">Debit</th><th className="text-right">Credit</th></tr></thead><tbody>{shown.map((l) => <tr key={l.id}><td>{l.loanId && has("clientRecord") ? <LoanLink id={l.loanId}>{l.memo}</LoanLink> : <strong>{l.memo}</strong>} <span className="mono-sub">{l.ref}</span></td><td>{timeLabel(l.createdAt)}</td><td>{l.accountName}</td><td>{directory.data?.[l.by ?? ""] ?? "—"}</td><td className="font-data text-right">{l.debit ? money(l.debit) : ""}</td><td className="font-data text-right">{l.credit ? money(l.credit) : ""}</td></tr>)}</tbody></table></TableWrap>{more}</>}</Loadable>
    </section>
  );
}
function StatementsTab() {
  const today = kampalaToday();
  const [range, setRange] = useState({ from: `${today.slice(0, 7)}-01`, to: today });
  const report = useQuery({ ...financialsQuery(range.from, range.to), enabled: Boolean(range.from && range.to && range.from <= range.to), placeholderData: keepPreviousData }), r = report.data;
  const block = (title: string, rows: Financials["income"], total: [string, number]) => <div><h3 className="panel-title">{title}</h3><dl className="detail-list">{rows.map((x) => <div key={x.code + x.name}><dt>{x.name}</dt><dd>{money(x.amount)}</dd></div>)}<div className="detail-total"><dt>{total[0]}</dt><dd>{money(total[1])}</dd></div></dl></div>;
  const sum = (rows: Financials["income"]) => rows.reduce((s, x) => s + x.amount, 0);
  return (
    <section className="panel" data-testid="statements">
      <div className="toolbar toolbar-wrap"><div className="filter-selects"><label className="date-filter">From<input type="date" value={range.from} max={range.to} onChange={(e) => setRange((v) => ({ ...v, from: e.target.value }))} /></label><label className="date-filter">To<input type="date" value={range.to} max={today} onChange={(e) => setRange((v) => ({ ...v, to: e.target.value }))} /></label></div>{r && <ExportButton name="statements" head={["Section", "Account", "Amount"]} rows={() => [...r.income.map((x) => ["Income", x.name, x.amount]), ...r.expenses.map((x) => ["Expenses", x.name, x.amount]), ["Surplus", "", r.surplus], ...r.assets.map((x) => ["Assets", x.name, x.amount]), ...r.liabilities.map((x) => ["Liabilities", x.name, x.amount]), ...r.equity.map((x) => ["Equity", x.name, x.amount])]} />}</div>
      {range.from > range.to ? <p className="field-error panel-pad">The start date must be before the end date.</p> : report.isError ? <ErrorState onRetry={() => report.refetch()} /> : !r ? <div className="table-skeleton"><Skeleton className="h-60" /></div> : <><div className="panel-pad split-grid">
        <div className="stack-small">{block("Income", r.income, ["Total income", sum(r.income)])}{block("Expenses", r.expenses, ["Surplus", r.surplus])}</div>
        <div className="stack-small">{block(`Position on ${dateLabel(r.to)}`, r.assets, ["Total assets", sum(r.assets)])}{block("Funded by", [...r.liabilities, ...r.equity], ["Total funding", sum(r.liabilities) + sum(r.equity)])}</div>
      </div><p className="panel-note">Cash basis: interest and fees count when received. Illustrative until an accountant has reviewed the accounts.</p></>}
    </section>
  );
}
