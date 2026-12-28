import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CircleAlert, Loader2, Pencil, Plus } from "lucide-react";
import { jobRoles, roleLabel } from "@/lib/permissions";
import { actionWord } from "./words";
import {
  actions, allocationExampleQuery, branchesQuery, has, allocationOrders, auditQuery, directoryQuery, exampleLoan, financeQuery, journalQuery, parTrendQuery, productsQuery,
  scorecardQuery, settingsQuery, summaryQuery, teamQuery, type ParRange, type Product, type Setting,
} from "@/lib/workspace";
import {
  EmptyState, ErrorState, ExportButton, initials, Loadable, Modal, money, NoAccess, Notice, PageIntro, Skeleton, StatRow, TableWrap, Switch, timeLabel,
  useNotice, usePaged, useRoles, useRun, useTheme, type NoticeApi,
} from "./ui";
import { AmountInput, Field } from "./inputs";
import { SearchField, useListState } from "./lists";
import { BranchesPanel, JobsPanel, StaffAdminPanel } from "./people";

const FlowChart = lazy(() => import("./charts").then((m) => ({ default: m.FlowChart })));
const ParChart = lazy(() => import("./charts").then((m) => ({ default: m.ParChart })));
const ScoreChart = lazy(() => import("./charts").then((m) => ({ default: m.ScoreChart })));
const Chart = ({ children }: { children: ReactNode }) => <Suspense fallback={<Skeleton className="h-full" />}>{children}</Suspense>;
const percent = (v: number | null) => (v === null ? "—" : `${v}%`);

/** True once an administrator has recorded that an accountant reviewed the ledger. Until then the notice shows. */
export function useLedgerReviewed() {
  const settings = useQuery(settingsQuery);
  return settings.data?.find((s) => s.key === "ledger_reviewed")?.value === true;
}

// ---------------------------------------------------------------- Reports
export function ReportsPage() {
  const { can } = useRoles();
  const summary = useQuery(summaryQuery);
  const reviewed = useLedgerReviewed();
  const s = summary.data;
  const ageTone: Record<string, string> = { "1-7": "fill-warning", "8-30": "fill-warning", "31-90": "fill-danger", "90+": "fill-danger" };
  if (summary.isError) return <div className="content-stack"><PageIntro title="Reports" /><ErrorState onRetry={() => summary.refetch()} /></div>;
  if (!s) return <div className="content-stack"><PageIntro title="Reports" /><Skeleton className="h-80" /></div>;
  const ageMax = Math.max(1, ...Object.values(s.ageing));
  return (
    <div className="content-stack">
      <PageIntro title="Reports" action={<span className="row-actions"><span className="field-hint" data-testid="report-as-at">As at {timeLabel(s.as_at)}, Kampala time</span><ExportButton name="portfolio-report" head={["Figure", "Value"]} rows={() => [["As at", s.as_at], ["Principal owed", s.balance], ["Interest owed", s.interest_outstanding], ["Penalties owed", s.penalty_outstanding], ["Open loans", s.open_loans], ["Overdue loans", s.overdue_count], ["Overdue principal", s.overdue_amount], ...(["30", "60", "90"] as const).map((d) => [`At risk over ${d} days (%)`, s.par[d]]), ...(["1-7", "8-30", "31-90", "90+"] as const).map((k) => [`Overdue ${k} days`, s.ageing[k]]), ["Written off", s.written_off_total], ...s.monthly_flow.flatMap((m) => [[`Lent ${m.month}`, m.disbursed], [`Collected ${m.month}`, m.collected]])]} /></span>} />
      {!reviewed && (
        <div className="pending-banner" role="note" data-testid="pending-accountant-review">
          <CircleAlert size={18} />
          <div><strong>Pending accountant review</strong>The ledger is cash-basis: interest and fees count as income only when they are received. The chart of accounts has not been reviewed by an accountant yet, so treat these figures as provisional.</div>
        </div>
      )}
      <StatRow items={[
        { label: "portfolio at risk over 30 days", value: `${s.par["30"]}%`, tone: s.par["30"] > 0 ? "danger" : "success" },
        { label: "over 60 days", value: `${s.par["60"]}%`, tone: s.par["60"] > 0 ? "danger" : "success" },
        { label: "over 90 days", value: `${s.par["90"]}%`, tone: s.par["90"] > 0 ? "danger" : "success" },
        { label: "written off", value: money(s.written_off_total) },
      ]} />
      <p className="field-hint">Portfolio at risk = principal still owed on open loans whose oldest unpaid instalment is more than that many days past its due date, divided by all principal still owed on open loans. A part payment does not reset that age. Written-off and closed loans are left out.</p>
      <ParTrendPanel />
      <section className="panel">
        <div className="panel-heading"><div><span className="eyebrow">Last 6 months</span><h3>Money lent and collected</h3></div></div>
        <div className="chart-box"><Chart><FlowChart data={s.monthly_flow} /></Chart></div>
      </section>
      <ScorecardPanel />
      <div className="insight-grid">
        <section className="panel panel-pad">
          <h3 className="panel-title">Overdue principal by days late</h3>
          <div className="signal-list">{(["1-7", "8-30", "31-90", "90+"] as const).map((k) => <div key={k}><div className="drawer-loan-top"><span>{k} days</span><strong className="font-data">{money(s.ageing[k])}</strong></div><div className="progress"><span className={ageTone[k]} style={{ width: `${(s.ageing[k] / ageMax) * 100}%` }} /></div></div>)}</div>
        </section>
        <section className="panel panel-pad">
          <h3 className="panel-title">Open loans by product</h3>
          {s.product_mix.length ? <div className="signal-list">{s.product_mix.map((p) => <div className="signal-item" key={p.name} data-testid={`report-product-${p.name}`}><div><strong>{p.name}</strong><span>{p.loans} open {p.loans === 1 ? "loan" : "loans"}</span></div><b>{money(p.outstanding)}</b></div>)}</div> : <p className="signal-empty">No open loans.</p>}
        </section>
      </div>
      {can("viewFinance") && <FinancePanel reviewed={reviewed} />}
    </div>
  );
}

function ParTrendPanel() {
  const [range, setRange] = useState<ParRange>("weeks");
  const trend = useQuery({ ...parTrendQuery(range), placeholderData: keepPreviousData });
  return (
    <section className="panel" data-testid="par-trend">
      <div className="panel-heading">
        <div><span className="eyebrow">Portfolio at risk</span><h3>Over time</h3></div>
        <div className="filter-tabs">{([["weeks", "12 weeks"], ["days", "30 days"]] as const).map(([value, label]) => <button key={value} className={`filter-tab ${range === value ? "filter-tab-active" : ""}`} aria-pressed={range === value} onClick={() => setRange(value)} data-testid={`button-par-${value}`}>{label}</button>)}</div>
      </div>
      {trend.isError ? <ErrorState onRetry={() => trend.refetch()} /> : !trend.data ? <div className="table-skeleton"><Skeleton className="h-60" /></div> : (
        <div className="chart-box chart-box-tall">
          <Chart><ParChart data={trend.data} /></Chart>
        </div>
      )}
      <p className="panel-note">Each point is the portfolio at risk as it stood at the end of that day, using the payments and reversals recorded by then. Days with no open loans show no point.</p>
    </section>
  );
}

export function ScorecardPanel() {
  const score = useQuery(scorecardQuery);
  return (
    <section className="panel" data-testid="scorecard">
      <div className="panel-heading"><div><span className="eyebrow">Team</span><h3>Officer and collector scorecard</h3></div></div>
      <Loadable query={score} empty={<EmptyState title="No activity yet" detail="People appear here once they have paid out a loan or recorded a payment." />}>
        {(rows) => (
          <>
            <div className="chart-box chart-box-tall">
              <Chart><ScoreChart rows={rows.slice(0, 12)} /></Chart>
            </div>
            <TableWrap><table className="data-table data-table-compact" data-testid="table-scorecard">
              <thead><tr><th>Person</th><th className="text-right">Book size</th><th className="text-right">At risk over 30 days</th><th className="text-right">Paying on time</th><th className="text-right">Collected</th></tr></thead>
              <tbody>{rows.slice(0, 50).map((r) => (
                <tr key={r.id} data-testid={`score-${r.name}`}>
                  <td><strong>{r.name}</strong><span className="mono-sub"> {roleLabel(r.roles)}</span></td>
                  <td className="font-data text-right">{money(r.book_amount)}<span className="mono-sub"> · {r.book_loans} {r.book_loans === 1 ? "loan" : "loans"}</span></td>
                  <td className="font-data text-right">{percent(r.par30)}</td>
                  <td className="font-data text-right">{percent(r.on_time_percent)}</td>
                  <td className="font-data text-right">{money(r.collected)}<span className="mono-sub"> · {r.payments} {r.payments === 1 ? "payment" : "payments"}</span></td>
                </tr>
              ))}</tbody>
            </table></TableWrap>
          </>
        )}
      </Loadable>
      <p className="panel-note">Shows everyone who has paid out a loan or recorded a payment. A person's book is the open loans they created the application for, paid out or collected on. Paying on time is the share of those loans that are not overdue. Collected counts payments they recorded that were not reversed.</p>
    </section>
  );
}

export function FinancePanel({ reviewed }: { reviewed: boolean }) {
  const finance = useQuery(financeQuery);
  const journal = useQuery(journalQuery);
  const f = finance.data;
  if (finance.isError) return <ErrorState onRetry={() => finance.refetch()} />;
  if (!f) return <Skeleton className="h-40" />;
  const agrees = f.portfolio_difference === 0 && f.trial_balance_difference === 0 && f.unbalanced_entries === 0;
  const pending = !reviewed && <span className="tag tag-pending" data-testid="ledger-pending">Pending accountant review</span>;
  return (
    <>
      <section className="panel" data-testid="finance-panel">
        <div className="panel-heading"><div><span className="eyebrow">Ledger</span><h3>Trial balance</h3></div><span className="row-actions">{pending}<span className={`tag ${agrees ? "tag-success" : "tag-danger"}`} data-testid="finance-agrees">{agrees ? "Ledger agrees with loans" : "Difference found"}</span></span></div>
        <TableWrap><table className="data-table data-table-compact">
          <thead><tr><th>Account</th><th className="text-right">Debit</th><th className="text-right">Credit</th><th className="text-right">Balance</th></tr></thead>
          <tbody>
            {f.accounts.map((a) => <tr key={a.code}><td><span className="mono-sub">{a.code}</span> {a.name}</td><td className="font-data text-right">{money(a.debit)}</td><td className="font-data text-right">{money(a.credit)}</td><td className="font-data text-right">{money(a.balance)}</td></tr>)}
            <tr><td><strong>Total</strong></td><td className="font-data text-right"><strong>{money(f.total_debit)}</strong></td><td className="font-data text-right"><strong>{money(f.total_credit)}</strong></td><td /></tr>
          </tbody>
        </table></TableWrap>
        <p className="field-hint panel-foot">Loan portfolio in the ledger {money(f.portfolio_ledger)} · principal owed across loans {money(f.portfolio_loans)} · difference {money(f.portfolio_difference)}. Interest is recognised when it is received.</p>
      </section>
      <section className="panel">
        <div className="panel-heading"><div><span className="eyebrow">Ledger</span><h3>Latest journal lines</h3></div>{pending}</div>
        <Loadable query={journal} empty={<EmptyState title="No journal entries yet" detail="Entries appear when loans are paid out and payments are recorded." />}>
          {(lines) => (
            <TableWrap><table className="data-table data-table-compact" data-testid="table-journal">
              <thead><tr><th>Entry</th><th>When</th><th>Account</th><th className="text-right">Debit</th><th className="text-right">Credit</th></tr></thead>
              <tbody>{lines.slice(0, 40).map((l) => <tr key={l.id}><td><span className="mono-sub">{l.ref}</span> {l.memo}</td><td>{timeLabel(l.createdAt)}</td><td>{l.accountName}</td><td className="font-data text-right">{l.debit ? money(l.debit) : ""}</td><td className="font-data text-right">{l.credit ? money(l.credit) : ""}</td></tr>)}</tbody>
            </table></TableWrap>
          )}
        </Loadable>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- Audit
function stateText(state: Record<string, unknown> | null) {
  if (!state) return "—";
  return Object.entries(state).filter(([, v]) => v === null || typeof v !== "object" || Array.isArray(v)).slice(0, 5)
    .map(([k, v]) => `${k.replace(/_/g, " ")}: ${typeof v === "number" ? new Intl.NumberFormat("en-UG").format(v) : Array.isArray(v) ? v.join(", ") : String(v)}`).join(" · ");
}
export function AuditPage() {
  const { can } = useRoles();
  const allowedHere = can("viewFinance");
  const audit = useQuery({ ...auditQuery, enabled: allowedHere });
  const directory = useQuery(directoryQuery);
  const { search: at, set } = useListState(), search = at.q ?? "";
  const rows = useMemo(() => (audit.data ?? []).filter((a) => `${actionWord(a.action)} ${a.entityRef ?? ""} ${a.reason ?? ""}`.toLowerCase().includes(search.toLowerCase())), [audit.data, search]);
  const { shown, more } = usePaged(rows, 50);
  if (!allowedHere) return <div className="content-stack"><PageIntro title="Audit trail" /><section className="panel"><NoAccess what="The audit trail" /></section></div>;
  return (
    <div className="content-stack">
      <PageIntro title="Audit trail" action={<ExportButton name="audit" disabled={!rows.length} head={["When", "Who", "Action", "Record", "Before", "After", "Reason"]} rows={() => rows.map((a) => [a.at, a.actorId ? directory.data?.[a.actorId] ?? "Staff" : "System", actionWord(a.action), a.entityRef, stateText(a.before), stateText(a.after), a.reason])} />} />
      <section className="panel">
        <div className="toolbar"><SearchField label="Search audit trail" placeholder="Search by action, reference or reason" value={search} onSearch={(q) => set({ q })} testId="input-search-audit" /><span className="result-count">{rows.length} entries · cannot be edited</span></div>
        <Loadable query={{ ...audit, data: audit.data ? rows : undefined } as typeof audit} empty={<EmptyState title="No entries" detail="Every action is recorded here." />}>
          {() => (<>
            <TableWrap><table className="data-table data-table-compact" data-testid="table-audit">
              <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Record</th><th>Before</th><th>After</th><th>Reason</th></tr></thead>
              <tbody>{shown.map((a) => <tr key={a.id}><td>{timeLabel(a.at)}</td><td>{a.actorId ? directory.data?.[a.actorId] ?? "Staff" : "System"}</td><td><strong>{actionWord(a.action)}</strong></td><td className="mono-sub">{a.entityRef ?? "—"}</td><td>{stateText(a.before)}</td><td>{stateText(a.after)}</td><td>{a.reason ?? "—"}</td></tr>)}</tbody>
            </table></TableWrap>{more}
          </>)}
        </Loadable>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- Settings
type RuleMeta =
  | { kind: "choice"; label: string; options: { value: unknown; label: string }[] }
  | { kind: "switch"; label: string }
  | { kind: "days"; label: string };
const orderLabels = ["Principal, then penalties, then interest", "Penalties, then interest, then principal", "Interest, then penalties, then principal"] as const;
const ruleMeta: Record<string, RuleMeta> = {
  schedule_start: { kind: "choice", label: "Instalment dates run from", options: [{ value: "payout", label: "The payout date" }, { value: "approval", label: "The approval date" }] },
  allocation_order: { kind: "choice", label: "A payment is applied in this order", options: allocationOrders.map((value, i) => ({ value, label: orderLabels[i] ?? value.join(", ") })) },
  allocation_scope: { kind: "choice", label: "Applied across", options: [{ value: "loan", label: "The whole loan, part by part" }, { value: "installment", label: "The oldest instalment first" }] },
  close_rule: { kind: "choice", label: "A loan closes when", options: [{ value: "all_components", label: "Principal, interest and penalties are all paid" }, { value: "principal_only", label: "The principal is paid" }] },
  allow_overpayment: { kind: "choice", label: "A payment above what is owed", options: [{ value: false, label: "Is refused" }, { value: true, label: "Is accepted and held against the loan" }] },
  distinct_approver: { kind: "switch", label: "The creator of an application cannot approve it" },
  distinct_disburser: { kind: "switch", label: "The approver cannot pay out the same loan" },
  distinct_kyc_decider: { kind: "switch", label: "The person who sent identity documents cannot verify them" },
  distinct_reconciliation_decider: { kind: "switch", label: "The person who submitted a count cannot approve it" },
  distinct_refund_decider: { kind: "switch", label: "The person who asked for a refund cannot decide it" },
  assigned_only: { kind: "switch", label: "Officers and collectors record payments only for their own clients" },
  reversal_approvers: { kind: "choice", label: "Reversing a payment takes", options: [{ value: 1, label: "One approver, with a reason" }, { value: 2, label: "Two approvers: one asks, another confirms" }] },
  writeoff_min_days_overdue: { kind: "days", label: "Days overdue before an administrator may write a loan off" },
  ledger_reviewed: { kind: "switch", label: "An accountant has reviewed the ledger and chart of accounts" },
};
const ruleGroups: { title: string; keys: string[] }[] = [
  { title: "Schedule", keys: ["schedule_start"] },
  { title: "Payments", keys: ["allocation_order", "allocation_scope", "close_rule", "allow_overpayment"] },
  { title: "Separation of duties", keys: ["distinct_approver", "distinct_disburser", "distinct_kyc_decider", "distinct_reconciliation_decider", "distinct_refund_decider", "assigned_only"] },
  { title: "Reversals and write-offs", keys: ["reversal_approvers", "writeoff_min_days_overdue"] },
  { title: "Ledger", keys: ["ledger_reviewed"] },
];

function RuleRow({ setting, editable, api }: { setting: Setting; editable: boolean; api: NoticeApi }) {
  const save = useRun(actions.saveSetting, api);
  const meta = ruleMeta[setting.key];
  const current = JSON.stringify(setting.value);
  const [days, setDays] = useState(String(setting.value));
  if (!meta) return null;
  const saved = "Rule saved. It applies to actions from now on.";
  let control;
  if (meta.kind === "switch") {
    control = editable
      ? <Switch on={setting.value === true} label={meta.label} disabled={save.pending} onChange={(next) => save.run({ key: setting.key, value: next }, saved)} testId={`switch-${setting.key}`} />
      : <b>{setting.value === true ? "On" : "Off"}</b>;
  } else if (meta.kind === "choice") {
    control = editable ? (
      <select aria-label={meta.label} value={current} disabled={save.pending} onChange={(e) => save.run({ key: setting.key, value: JSON.parse(e.target.value) as unknown }, saved)} data-testid={`select-${setting.key}`}>
        {meta.options.map((o) => <option key={o.label} value={JSON.stringify(o.value)}>{o.label}</option>)}
      </select>
    ) : <b>{meta.options.find((o) => JSON.stringify(o.value) === current)?.label ?? String(setting.value)}</b>;
  } else {
    control = editable ? (
      <form className="row-actions" onSubmit={(e) => { e.preventDefault(); save.run({ key: setting.key, value: Number(days) }, saved); }}>
        <input aria-label={meta.label} type="number" min="0" step="1" value={days} onChange={(e) => setDays(e.target.value)} className="input-narrow" data-testid={`input-${setting.key}`} />
        <button className="button button-small button-outline" disabled={save.pending || days === String(setting.value) || days === ""}>Save</button>
      </form>
    ) : <b>{String(setting.value)}</b>;
  }
  return (
    <div className="toggle-row" data-testid={`rule-${setting.key}`}>
      <div><strong>{meta.label}</strong><span>{setting.description}</span></div>
      {control}
    </div>
  );
}

/** A payment split under each possible order, recalculated by the backend as the amounts change. Nothing is saved. */
function AllocationExample({ order, scope, closeRule }: { order: unknown; scope: string; closeRule: string }) {
  const [amount, setAmount] = useState("600000");
  const [penalty, setPenalty] = useState("0");
  const pay = Math.max(0, Math.floor(Number(amount) || 0));
  const pen = Math.max(0, Math.floor(Number(penalty) || 0));
  const example = useQuery({ ...allocationExampleQuery(scope, pay, pen), placeholderData: keepPreviousData });
  const owed = exampleLoan.principal + exampleLoan.interest + pen;
  return (
    <div className="example-box" data-testid="allocation-example">
      <p><strong>Worked example.</strong> Paying {money(pay)} against a loan owing {money(exampleLoan.principal)} principal + {money(exampleLoan.interest)} interest{pen ? ` + ${money(pen)} penalties` : ""}, in {exampleLoan.installments} instalments, applied {scope === "installment" ? "to the oldest instalment first" : "across the whole loan"}.</p>
      <div className="inline-form">
        <Field label="Payment (UGX)"><AmountInput  value={amount} onChange={setAmount} data-testid="input-example-amount" /></Field>
        <Field label="Penalties owed (UGX)"><AmountInput  value={penalty} onChange={setPenalty} data-testid="input-example-penalty" /></Field>
      </div>
      {example.isError ? <ErrorState onRetry={() => example.refetch()} /> : !example.data ? <Skeleton className="h-28" /> : (
        <TableWrap><table className="data-table data-table-compact" data-testid="table-allocation-example">
          <thead><tr><th>Order</th><th className="text-right">To principal</th><th className="text-right">To penalties</th><th className="text-right">To interest</th><th className="text-right">Still owed</th><th>Loan</th></tr></thead>
          <tbody>{allocationOrders.map((o, i) => {
            const r = example.data[i];
            if (!r) return null;
            const inUse = JSON.stringify(o) === JSON.stringify(order);
            const left = r.principal_left + r.interest_left + r.penalty_left;
            const closes = closeRule === "principal_only" ? r.closes_principal_only : r.closes_all_components;
            return (
              <tr key={orderLabels[i]} className={inUse ? "row-current" : ""} data-testid={`example-${o[0]}-first`}>
                <td><strong>{orderLabels[i]}</strong>{inUse && <span className="mono-sub"> · in use</span>}</td>
                <td className="font-data text-right">{money(r.principal)}</td>
                <td className="font-data text-right">{money(r.penalty)}</td>
                <td className="font-data text-right">{money(r.interest)}</td>
                <td className="font-data text-right">{money(left)}</td>
                <td>{closes ? (left > 0 ? `Closes with ${money(left)} unpaid` : "Closes") : "Stays open"}</td>
              </tr>
            );
          })}</tbody>
        </table></TableWrap>
      )}
      {pay > owed && <p className="field-hint">This payment is {money(pay - owed)} more than the {money(owed)} owed, so it would {example.data ? "be refused unless payments above what is owed are accepted" : "not be applied in full"}.</p>}
    </div>
  );
}

const blankProduct: Omit<Product, "id" | "termsConfirmed"> & { id: string | null } = { id: null, name: "", code: "", monthlyRate: 10, installments: 2, cycleDays: 14, graceDays: 7, minAmount: 50000, maxAmount: 3000000, processingFee: 0, lateFee: 0, active: true };
function ProductModal({ product, onClose, pageNotice }: { product: typeof blankProduct; onClose: () => void; pageNotice: NoticeApi }) {
  const api = useNotice();
  const save = useRun(actions.saveProduct, api);
  const [p, setP] = useState(product);
  const num = (key: "monthlyRate" | "installments" | "cycleDays" | "graceDays" | "minAmount" | "maxAmount" | "processingFee" | "lateFee", label: string, step = "1") => (
    <Field label={label}><input type="number" min="0" step={step} value={p[key]} onChange={(e) => setP((v) => ({ ...v, [key]: Number(e.target.value) }))} required data-testid={`input-product-${key}`} /></Field>
  );
  return (
    <Modal title={product.id ? "Edit product" : "New product"} eyebrow="Loan products" onClose={onClose} api={api}>
      <form className="modal-form" onSubmit={(e) => { e.preventDefault(); save.run(p, "", () => { pageNotice.ok(`${p.name} saved. Loans already paid out keep their terms.`); onClose(); }); }}>
        <Field label="Name"><input value={p.name} onChange={(e) => setP((v) => ({ ...v, name: e.target.value }))} required minLength={2} data-testid="input-product-name" /></Field>
        <Field label="Code"><input value={p.code} onChange={(e) => setP((v) => ({ ...v, code: e.target.value }))} required minLength={2} data-testid="input-product-code" /></Field>
        <div className="form-grid">
          {num("monthlyRate", "Interest per month (%)", "0.01")}
          {num("installments", "Number of instalments")}
          {num("cycleDays", "Days between instalments")}
          {num("graceDays", "Grace days")}
          {num("minAmount", "Smallest loan (UGX)")}
          {num("maxAmount", "Largest loan (UGX)")}
          {num("processingFee", "Processing fee (%)", "0.01")}
          {num("lateFee", "Late fee (%)", "0.01")}
        </div>
        <label className="check-row"><input type="checkbox" checked={p.active} onChange={(e) => setP((v) => ({ ...v, active: e.target.checked }))} /> Offered for new applications</label>
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="button button-primary" disabled={save.pending} data-testid="button-save-product">{save.pending && <Loader2 className="spin" size={15} />} Save product</button>
        </div>
      </form>
    </Modal>
  );
}

function TeamPanel({ api }: { api: NoticeApi }) {
  const { me } = useRoles();
  const team = useQuery(teamQuery);
  const setRoles = useRun(actions.setStaffRoles, api);
  const [draft, setDraft] = useState<Record<string, string[]>>({}), [q, setQ] = useState("");
  const people = (team.data ?? []).filter((m) => `${m.name} ${m.email}`.toLowerCase().includes(q.toLowerCase())), { shown, more } = usePaged(people, 12);
  return (
    <section className="panel preferences-panel" data-testid="team-panel">
      <div className="settings-heading"><div><span className="eyebrow">Team</span><h3>Roles and access</h3></div></div>
      {(team.data?.length ?? 0) > 12 && <div className="staff-search"><SearchField label="Search staff" placeholder="Search by name or email" value={q} onSearch={setQ} testId="input-search-team" /></div>}
      <div className="toggle-list">
        {shown.map((member) => {
          const current = member.roles.filter((r) => r !== "staff");
          const chosen = draft[member.id] ?? current;
          const changed = [...chosen].sort().join() !== [...current].sort().join();
          const self = member.id === me?.userId;
          return (
            <div className="toggle-row team-row" key={member.id} data-testid={`team-${member.email}`}>
              <div><strong>{member.name || member.email}</strong><span>{member.email} · {member.roles.length ? roleLabel(member.roles) : "Waiting for approval"}</span></div>
              {self ? <span className="muted-action">You cannot change your own access</span> : (
                <div className="role-checks">
                  {jobRoles.map((r) => (
                    <label key={r.value} className="check-row"><input type="checkbox" disabled={setRoles.pending} checked={chosen.includes(r.value)} onChange={(e) => setDraft((d) => ({ ...d, [member.id]: e.target.checked ? [...chosen, r.value] : chosen.filter((x) => x !== r.value) }))} data-testid={`role-${member.email}-${r.value}`} /> {r.label}</label>
                  ))}
                  <button className="button button-small button-primary" disabled={!changed || setRoles.pending} onClick={() => setRoles.run({ userId: member.id, roles: chosen }, chosen.length ? `${member.name || member.email} is now ${chosen.map((c) => jobRoles.find((j) => j.value === c)?.label).join(", ")}.` : `${member.name || member.email} no longer has access.`, () => setDraft((d) => { const next = { ...d }; delete next[member.id]; return next; }))} data-testid={`save-roles-${member.email}`}>Save</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {more}
    </section>
  );
}

export function ProductsPanel({ api }: { api: NoticeApi }) {
  const { can } = useRoles();
  const products = useQuery(productsQuery);
  const confirm = useRun(actions.confirmProduct, api);
  const [editing, setEditing] = useState<typeof blankProduct | null>(null);
  const admin = can("administer");
  const unconfirmed = (products.data ?? []).some((p) => !p.termsConfirmed);
  return (
    <>
      <section className="panel">
        <div className="panel-heading"><div><span className="eyebrow">Lending</span><h3>Loan products</h3></div>{admin && <button className="button button-outline" onClick={() => setEditing(blankProduct)} data-testid="button-new-product"><Plus size={15} /> New product</button>}</div>
        <Loadable query={products} empty={<EmptyState title="No products yet" detail={admin ? "Add the first loan product." : "An administrator needs to add loan products."} />}>
          {(list) => (
            <TableWrap><table className="data-table" data-testid="table-products">
              <thead><tr><th>Product</th><th>Interest</th><th>Repayment</th><th>Amount</th><th>Fees</th><th>Status</th>{admin && <th />}</tr></thead>
              <tbody>{list.map((p) => (
                <tr key={p.id} data-testid={`row-product-${p.code}`}>
                  <td><strong>{p.name}</strong><span className="mono-sub"> {p.code}</span>{!p.termsConfirmed && <> <span className="tag tag-pending" data-testid={`needs-confirmation-${p.code}`}>Needs confirmation</span></>}</td>
                  <td>{p.monthlyRate}% a month</td>
                  <td>{p.installments} x {p.cycleDays} days · {p.graceDays} grace days</td>
                  <td>{money(p.minAmount)} to {money(p.maxAmount)}</td>
                  <td>{p.processingFee}% fee · {p.lateFee}% late fee</td>
                  <td>{p.active ? "Offered" : "Not offered"}</td>
                  {admin && <td className="text-right"><span className="row-actions">
                    <button className="button button-small button-ghost" disabled={confirm.pending} onClick={() => confirm.run({ id: p.id, confirmed: !p.termsConfirmed }, p.termsConfirmed ? `${p.name} is marked as needing confirmation again.` : `${p.name}'s terms are marked as confirmed.`)} data-testid={`button-confirm-product-${p.code}`}>{p.termsConfirmed ? "Unconfirm" : "Confirm terms"}</button>
                    <button className="button button-small button-ghost" onClick={() => setEditing({ ...p })} aria-label={`Edit ${p.name}`} data-testid={`button-edit-product-${p.code}`}><Pencil size={14} /> Edit</button>
                  </span></td>}
                </tr>
              ))}</tbody>
            </table></TableWrap>
          )}
        </Loadable>
        {unconfirmed && <p className="panel-note" data-testid="products-note">Products marked "Needs confirmation" carry placeholder terms that have not been confirmed as the real ones.</p>}
      </section>
      {editing && <ProductModal product={editing} onClose={() => setEditing(null)} pageNotice={api} />}
    </>
  );
}

export function SettingsPage() {
  const { me, roles, can } = useRoles();
  const api = useNotice();
  const settings = useQuery(settingsQuery);
  const { dark, setDark } = useTheme();
  const admin = can("administer");
  const branches = useQuery({ ...branchesQuery, enabled: has("branches") });
  const branch = !has("branches") ? "Kampala Central" : branches.data?.find((b) => b.id === me?.branchId)?.name ?? "All branches";
  const byKey = new Map((settings.data ?? []).map((s) => [s.key, s]));
  return (
    <div className="content-stack settings-page">
      <PageIntro title="Settings" />
      <Notice api={api} />
      <section className="panel settings-card">
        <div className="role-display"><div className="avatar avatar-large avatar-gold">{initials(me?.name ?? "U")}</div><div><strong>{me?.name}</strong><span>{me?.email}</span></div><span className="tag tag-success" data-testid="my-role">{roleLabel(roles)}</span></div>
        <p className="settings-copy">{branch} · Ugandan Shilling (UGX) · Kampala time. What you see and can do is set by the role an administrator gave you.</p>
        <div className="toggle-row" data-testid="appearance-row">
          <div><strong>Dark mode</strong><span>Remembered on this device.</span></div>
          <Switch on={dark} onChange={setDark} label="Dark mode" testId="switch-dark-mode" />
        </div>
      </section>
      <ProductsPanel api={api} />
      <section className="panel preferences-panel" data-testid="rules-panel">
        <div className="settings-heading"><div><span className="eyebrow">Lending</span><h3>Rules</h3></div></div>
        {settings.isError ? <ErrorState onRetry={() => settings.refetch()} /> : !settings.data ? <div className="table-skeleton"><Skeleton className="h-14" /><Skeleton className="h-14" /></div> : (
          <div className="toggle-list">
            {ruleGroups.map((group) => (
              <div className="rule-group" key={group.title}>
                <h4>{group.title}</h4>
                <div className="toggle-list">
                  {group.keys.map((key) => {
                    const s = byKey.get(key);
                    if (!s) return null;
                    return (
                      <div key={`${key}-${JSON.stringify(s.value)}`}>
                        <RuleRow setting={s} editable={admin} api={api} />
                        {key === "allocation_scope" && <AllocationExample order={byKey.get("allocation_order")?.value} scope={String(s.value)} closeRule={String(byKey.get("close_rule")?.value)} />}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
        {!admin && <p className="field-hint">Only an administrator can change these.</p>}
      </section>
      {admin && <TeamPanel api={api} />}
      {admin && <StaffAdminPanel api={api} />}
      {has("branches") && <BranchesPanel api={api} />}
      {has("jobs") && can("applyLateFees") && <JobsPanel api={api} />}
    </div>
  );
}
