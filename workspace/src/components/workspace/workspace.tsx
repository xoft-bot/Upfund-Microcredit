import { useContext, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowDownToLine, ArrowRight, Check, CircleDollarSign, ClipboardList, FileBarChart, Loader2, MapPin, Plus, Smartphone, TrendingDown, TrendingUp, Users, X } from "lucide-react";
import {
  actions, activityQuery, directoryQuery, has, newRequestKey, pageQuery, productsQuery, quoteQuery, reversalRequestsQuery, statementQuery, summaryQuery,
  type Application, type ApplicationStatus, type Client, type Loan, type Method, type Product, type Statement,
} from "@/lib/workspace";
import {
  compactMoney, dateLabel, Drawer, EmptyState, ErrorState, initials, kampalaToday, Loadable, Modal, money, Notice, PageIntro, ReasonModal, relativeTime, RoleContext,
  ShapeSkeleton, Skeleton, StatRow, TableWrap, StatusPill, timeLabel, useCollect, useNotice, useOnlyMine, useRoles, useRule, useRun, type NoticeApi,
} from "./ui";
import { AmountInput, Field, PhoneInput } from "./inputs";
import { ClientPicker, LoanPicker, Picker, SearchField, StatSkeleton, useListState, useOne, usePage } from "./lists";
import { NEW_OVERDUE_DAYS } from "@/lib/overdue-summary";
import { OverdueSummary } from "./overdue-summary";
import { ReceiptModal } from "./receipt";


function Trend({ now, before }: { now: number; before: number }) {
  if (!before) return <span className="trend trend-flat">new</span>;
  const value = ((now - before) / before) * 100;
  const up = value >= 0;
  return <span className={`trend ${up ? "trend-up" : "trend-down"}`}>{up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}{Math.abs(value).toFixed(0)}%</span>;
}

// ---------------------------------------------------------------- Overview
export function OverviewPage() {
  const role = useContext(RoleContext);
  const summary = useQuery(summaryQuery);
  // Each short list is asked for on its own, so opening the app never loads the whole book.
  const late = useQuery(pageQuery("loans", { status: "overdue", sort: "due", limit: 6 })), soon = useQuery(pageQuery("loans", { status: "active", sort: "due", limit: 4 }));
  const approved = useQuery(pageQuery("applications", { status: "approved", limit: 6 })), undecided = useQuery(pageQuery("applications", { status: "waiting", limit: 6 }));
  const fresh = useQuery(pageQuery("loans", { status: "overdue", maxDays: NEW_OVERDUE_DAYS, sort: "owed", limit: 3 }));
  const activity = useQuery(activityQuery);
  const [tab, setTab] = useState<"todo" | "recent">(role === "Accountant" ? "recent" : "todo");
  useEffect(() => setTab(role === "Accountant" ? "recent" : "todo"), [role]);
  const s = summary.data;
  if (summary.isError && !s) return <div className="home"><ErrorState onRetry={() => summary.refetch()} /></div>;
  if (!s) return <div className="home"><Skeleton className="h-44" /><div className="stat-row">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-24" />)}</div><Skeleton className="h-60" /></div>;

  const overdueShare = s.open_loans ? s.overdue_count / s.open_loans : 0;
  const tag = overdueShare >= 0.1 ? { label: "Act now", tone: "tag-danger" } : overdueShare >= 0.05 ? { label: "Watch", tone: "tag-warning" } : { label: "On track", tone: "tag-success" };
  const records = has("clientRecord");
  const loanLink = (id: string, list: "/collections" | "/calendar") => (records ? { to: "/loans/$loanId" as const, params: { loanId: id } } : { to: list });
  const appLink = (id: string, list: "/disbursements" | "/approvals") => (records ? { to: "/applications/$applicationId" as const, params: { applicationId: id } } : { to: list });
  const overdue = (late.data?.rows ?? []).map((l) => ({ id: l.id, tone: "danger", title: l.clientName, sub: `Overdue ${l.daysOverdue} days · ${l.ref}`, value: money(l.totalOutstanding), link: loanLink(l.id, "/collections") }));
  const newRows = (fresh.data?.rows ?? []).map((l) => ({ id: l.id, name: l.clientName, days: l.daysOverdue, amount: l.totalOutstanding }));
  const payouts = (approved.data?.rows ?? []).map((x) => ({ id: x.id, tone: "info", title: x.clientName, sub: "Approved · ready to pay out", value: money(x.requestedAmount), link: appLink(x.id, "/disbursements") }));
  const decisions = (undecided.data?.rows ?? []).map((x) => ({ id: x.id, tone: "warning", title: x.clientName, sub: "Waiting for a decision", value: money(x.requestedAmount), link: appLink(x.id, "/approvals") }));
  const upcoming = (soon.data?.rows ?? []).map((l) => ({ id: `d-${l.id}`, tone: "warning", title: l.clientName, sub: `Due ${dateLabel(l.nextDueOn)}`, value: money(l.nextDueAmount), link: loanLink(l.id, "/calendar") }));
  const counts = s.reconciliations_waiting ? [{ id: "counts", tone: "warning", title: s.reconciliations_waiting === 1 ? "1 count to approve" : `${s.reconciliations_waiting} counts to approve`, sub: "Daily takings", value: "", link: { to: "/reconciliation" as const } }] : [];
  const checks = s.kyc_waiting ? [{ id: "kyc", tone: "warning", title: s.kyc_waiting === 1 ? "1 identity check waiting" : `${s.kyc_waiting} identity checks waiting`, sub: "Documents to review", value: "", link: { to: "/kyc" as const } }] : [];
  // Each role sees its own work first; at most six items so the page stays short.
  const todo = (role === "Collector" ? [...overdue, ...upcoming]
    : role === "Accountant" ? [...counts, ...payouts, ...overdue]
      : role === "Loan officer" ? [...overdue.slice(0, 3), ...decisions.slice(0, 2), ...upcoming]
        : [...counts, ...overdue.slice(0, 2), ...payouts.slice(0, 1), ...decisions, ...checks, ...upcoming]).slice(0, 6);


  const shortcuts = [
    { to: "/collections" as const, label: "Record payment", icon: ArrowDownToLine },
    { to: "/applications" as const, label: "New loan", icon: ClipboardList },
    { to: "/clients" as const, label: "Add client", icon: Users },
    { to: "/reports" as const, label: "Reports", icon: FileBarChart },
  ];
  const order = role === "Loan officer" ? [1, 2, 0, 3] : role === "Accountant" ? [3, 0, 1, 2] : [0, 1, 2, 3];

  return (
    <div className="home">
      {summary.isError && <ErrorState stale onRetry={() => summary.refetch()} />}
      <section className="balance-card" data-testid="metric-outstanding-principal">
        <div className="balance-top"><span>Portfolio balance</span><span className={`tag ${tag.tone}`} data-testid="health-banner">{tag.label}</span></div>
        <strong className="balance-value">{money(s.balance)}</strong>
        <span className="balance-sub">{s.open_loans} open loans · {compactMoney(s.total_disbursed)} lent in total · as at {timeLabel(s.as_at)}</span>
        <StatRow items={[
          { label: "Collected this month", value: <>{compactMoney(s.collected_this_month)} <Trend now={s.collected_this_month} before={s.collected_last_month} /></>, testId: "metric-collected-month" },
          { label: "Paying on time", value: s.on_time_percent !== null ? `${Number(s.on_time_percent).toFixed(0)}%` : "—", testId: "metric-repayment-rate" },
        ]} />
      </section>

      <nav className="quick-actions" aria-label="Quick actions">
        {order.map((i) => { const a = shortcuts[i]!; return <Link key={a.label} to={a.to} className="quick-action"><span><a.icon size={20} /></span>{a.label}</Link>; })}
      </nav>

      <StatRow items={role === "Accountant" ? [
        { label: "Ready to pay out", value: s.ready_to_pay_out, sub: "applications", to: "/disbursements", testId: "kpi-ready" },
        { label: "Not yet counted", value: s.unreconciled_count, sub: compactMoney(s.unreconciled_amount), tone: "warning", to: "/reconciliation", testId: "kpi-uncounted" },
        { label: "Counts to approve", value: s.reconciliations_waiting, sub: "daily takings", tone: "info", to: "/reconciliation", testId: "kpi-counts" },
        { label: "Overdue", value: s.overdue_count, sub: compactMoney(s.overdue_amount), tone: "danger", to: "/collections", testId: "kpi-overdue" },
      ] : [
        { label: "In review", value: s.in_review, sub: "applications", tone: "info", to: "/approvals", testId: "kpi-in-review" },
        { label: "Due this week", value: s.due_this_week, sub: "loans", tone: "warning", to: "/calendar", testId: "kpi-due-week" },
        { label: "Overdue", value: s.overdue_count, sub: compactMoney(s.overdue_amount), tone: "danger", to: "/collections", testId: "kpi-overdue" },
        { label: "Ready to pay out", value: s.ready_to_pay_out, sub: "applications", to: "/disbursements", testId: "kpi-ready" },
      ]} />

      {fresh.data && late.data && <OverdueSummary rows={newRows} link={(r, children) => <Link {...loanLink(r.id, "/collections")}>{children}</Link>}
        figures={fresh.data.total ? { newCount: fresh.data.total, newAmount: fresh.data.amount ?? 0, allCount: late.data.total, allAmount: late.data.amount ?? 0, largest: newRows.map(({ days, amount }) => ({ days, amount })) } : null} />}

      <section className="panel list-card">
        <div className="segmented" role="tablist">
          <button role="tab" aria-selected={tab === "todo"} onClick={() => setTab("todo")}>To do {todo.length > 0 && <i>{todo.length}</i>}</button>
          <button role="tab" aria-selected={tab === "recent"} onClick={() => setTab("recent")}>Recent</button>
        </div>
        {tab === "todo"
          ? (todo.length ? <ul className="simple-list">{todo.map((t) => <li key={t.id}><Link {...t.link}><span className={`dot fill-${t.tone}`} /><div><strong>{t.title}</strong><small>{t.sub}</small></div><b>{t.value}</b></Link></li>)}</ul> : [late, soon, approved, undecided].some((x) => x.isLoading) ? <ShapeSkeleton shape="list" rows={4} /> : <p className="list-empty"><Check size={16} /> All caught up</p>)
          : (activity.data?.length ? <ul className="simple-list">{activity.data.slice(0, 6).map((a) => <li key={a.id}><div className="row"><span className="dot fill-info" /><div><strong>{a.title}</strong><small>{a.detail}</small></div><small>{relativeTime(a.timestamp)}</small></div></li>)}</ul> : <p className="list-empty">No activity yet</p>)}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- Applications, approvals, payout
const stageFilters = { All: "", Pending: "pending", Approved: "approved", Disbursed: "disbursed", Declined: "declined" } as const;

function PayOutModal({ application, onClose, pageNotice }: { application: Application; onClose: () => void; pageNotice: NoticeApi }) {
  const api = useNotice();
  const pay = useRun(actions.payOut, api);
  const [requestKey] = useState(newRequestKey);
  const [method, setMethod] = useState<Method>("mobile_money");
  const [reference, setReference] = useState("");
  return (
    <Modal title="Pay out loan" eyebrow={application.ref} onClose={onClose} api={api}>
      <form className="modal-form" onSubmit={(e) => { e.preventDefault(); pay.run({ applicationId: application.id, method, reference, requestKey }, `${application.clientName} was paid out and the loan is open.`, () => { pageNotice.ok(`${application.clientName} was paid out and the loan is open.`); onClose(); }); }}>
        <div className="summary-line"><span>{application.clientName} · {application.productName}</span><b>{money(application.requestedAmount)}</b></div>
        <MethodPicker method={method} onChange={setMethod} />
        <Field label="Payout reference"><input value={reference} onChange={(e) => setReference(e.target.value)} required minLength={3} placeholder="e.g. mobile money or cash voucher number" data-testid="input-payout-reference" /></Field>
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="button button-primary" disabled={pay.pending || reference.trim().length < 3} data-testid="button-confirm-payout">{pay.pending && <Loader2 className="spin" size={15} />} Pay out</button>
        </div>
      </form>
    </Modal>
  );
}

export function MethodPicker({ method, onChange }: { method: Method; onChange: (m: Method) => void }) {
  return (
    <fieldset><legend>Payment method</legend>
      <div className="method-grid">
        <button type="button" className={`method-option ${method === "mobile_money" ? "method-selected" : ""}`} aria-pressed={method === "mobile_money"} onClick={() => onChange("mobile_money")} data-testid="button-method-mobile-money"><Smartphone size={17} /><span>Mobile money</span><small>MTN / Airtel wallet</small></button>
        <button type="button" className={`method-option ${method === "cash" ? "method-selected" : ""}`} aria-pressed={method === "cash"} onClick={() => onChange("cash")} data-testid="button-method-cash"><CircleDollarSign size={17} /><span>Cash</span><small>Received in person</small></button>
      </div>
    </fieldset>
  );
}

/** The next step on an application for the person signed in: submit, review, approve, decline or pay out. */
export function ApplicationActions({ application: a, api }: { application: Application; api: NoticeApi }) {
  const { can, me } = useRoles();
  const move = useRun(actions.moveApplication, api);
  const [declining, setDeclining] = useState(false);
  const [paying, setPaying] = useState(false);
  const declineApi = useNotice();
  const otherApprover = useRule("distinct_approver");
  const otherPayer = useRule("distinct_disburser");
  const decline = useRun(actions.moveApplication, declineApi);
  const step = (to: ApplicationStatus, done: string) => move.run({ id: a.id, from: a.status, to }, done);
  const needsRisk = has("risk") && a.riskScore === null;
  const declineButton = <button className="button button-small button-ghost" onClick={() => { declineApi.clear(); setDeclining(true); }} data-testid={`button-decline-${a.ref}`}>Decline</button>;

  function next() {
    if (a.status === "draft") return can("submitApplication") ? <button className="button button-small button-outline" disabled={move.pending} onClick={() => step("submitted", `${a.clientName}'s application was submitted.`)} data-testid={`button-submit-${a.ref}`}>Submit <ArrowRight size={14} /></button> : <span className="muted-action">Draft</span>;
    if (a.status === "submitted") {
      if (!can("decideApplication")) return <span className="muted-action">With manager</span>;
      if (a.clientKyc !== "verified") return <Link to="/kyc" className="muted-action">Identity check needed</Link>;
      return <button className="button button-small button-outline" disabled={move.pending} onClick={() => step("under_review", `${a.clientName}'s application is under review.`)} data-testid={`button-review-${a.ref}`}>Start review <ArrowRight size={14} /></button>;
    }
    if (a.status === "under_review") {
      if (!can("decideApplication")) return <span className="muted-action">With manager</span>;
      const own = otherApprover && a.createdBy === me?.userId;
      return (
        <span className="row-actions">
          {own ? <span className="muted-action">Needs another approver</span> : needsRisk ? <Link to="/applications/$applicationId" params={{ applicationId: a.id }} className="button button-small button-outline" data-testid={`link-risk-${a.ref}`}>Add risk check</Link> : <button className="button button-small button-primary" disabled={move.pending} onClick={() => step("approved", `${a.clientName}'s application was approved.`)} data-testid={`button-approve-${a.ref}`}><Check size={14} /> Approve</button>}
          {declineButton}
        </span>
      );
    }
    if (a.status === "approved") {
      if (!can("payOut")) return <span className="muted-action">Waiting for payout</span>;
      if (otherPayer && a.decidedBy === me?.userId) return <span className="muted-action">Needs another person to pay out</span>;
      return <button className="button button-small button-primary" onClick={() => setPaying(true)} data-testid={`button-payout-${a.ref}`}><ArrowDownToLine size={14} /> Pay out</button>;
    }
    if (a.status === "declined") return <span className="muted-action" title={a.decisionReason ?? ""}>{a.decisionReason ?? "Declined"}</span>;
    return <span className="muted-action">Paid out</span>;
  }
  return (
    <>
      {next()}
      {declining && <ReasonModal title="Decline application" eyebrow={a.ref} label="Reason for declining" confirm="Decline" pending={decline.pending} api={declineApi} onClose={() => setDeclining(false)}
        onSubmit={(reason) => decline.run({ id: a.id, from: a.status, to: "declined", reason }, "", () => { api.ok(`${a.clientName}'s application was declined.`); setDeclining(false); })} />}
      {paying && <PayOutModal application={a} onClose={() => setPaying(false)} pageNotice={api} />}
    </>
  );
}

function ApplicationRows({ applications, api }: { applications: Application[]; api: NoticeApi }) {
  const records = has("clientRecord");
  return (
    <>
      <TableWrap>
        <table className="data-table">
          <thead><tr><th>Client</th><th>Product</th><th className="text-right">Requested</th><th>Created</th><th>Status</th><th className="text-right">Action</th></tr></thead>
          <tbody>
            {applications.map((a) => (
              <tr key={a.id} data-testid={`row-application-${a.ref}`}>
                <td><div className="person-cell"><div className="avatar">{initials(a.clientName)}</div><div>{records ? <Link to="/applications/$applicationId" params={{ applicationId: a.id }} className="record-link">{a.clientName}</Link> : <strong>{a.clientName}</strong>}<span className="mono-sub">{a.ref}</span></div></div></td>
                <td>{a.productName}</td>
                <td className="font-data text-right">{money(a.requestedAmount)}</td>
                <td>{dateLabel(a.createdAt)}</td>
                <td><StatusPill value={a.status} /></td>
                <td className="text-right"><ApplicationActions application={a} api={api} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
    </>
  );
}

export function ApplicationsPage({ queue }: { queue?: "approvals" | "disbursements" }) {
  const { can } = useRoles();
  const api = useNotice();
  const { search, set } = useListState();
  const summary = useQuery(summaryQuery);
  const status = queue === "approvals" ? "waiting" : queue === "disbursements" ? "approved" : search.status;
  const list = usePage("applications", { q: search.q, status });
  const [showCreate, setShowCreate] = useState(false);
  const p = summary.data?.pipeline;
  const title = queue === "approvals" ? "Approvals" : queue === "disbursements" ? "Payouts" : "Applications";
  return (
    <div className="content-stack">
      <PageIntro title={title} action={!queue && can("createApplication") ? <button className="button button-primary" onClick={() => setShowCreate(true)} data-testid="button-new-application"><Plus size={16} /> New application</button> : undefined} />
      <Notice api={api} />
      {!p && !queue && <StatSkeleton count={4} failed={summary.isError} />}
      {p && !queue && <StatRow items={[{ label: "new", value: p.draft + p.submitted, tone: "warning" }, { label: "in review", value: p.under_review, tone: "info" }, { label: "ready to pay out", value: p.approved, tone: "success" }, { label: "paid out", value: p.disbursed }]} />}
      <section className="panel">
        <div className="toolbar toolbar-wrap">
          <SearchField label="Search applications" placeholder="Search by client, product or reference" value={search.q ?? ""} onSearch={(q) => set({ q })} busy={list.searching} testId="input-search-applications" />
          {!queue && <div className="filter-tabs">{(Object.keys(stageFilters) as (keyof typeof stageFilters)[]).map((item) => <button key={item} className={`filter-tab ${(search.status ?? "") === stageFilters[item] ? "filter-tab-active" : ""}`} aria-pressed={(search.status ?? "") === stageFilters[item]} onClick={() => set({ status: stageFilters[item] })} data-testid={`button-filter-${item.toLowerCase()}`}>{item}{item === "All" && list.counts ? ` · ${list.counts["all"]}` : ""}</button>)}</div>}
        </div>
        <Loadable query={list.rows}
          empty={search.q ? <NoMatch what="application" clear={() => set({ q: undefined })} /> : <EmptyState title={queue === "approvals" ? "Nothing waiting for a decision" : queue === "disbursements" ? "Nothing waiting to be paid out" : "No applications here"} detail={queue ? "New items appear here as soon as they are ready." : "Try another filter or start a new application."} />}>
          {(rows) => <><ApplicationRows applications={rows} api={api} />{list.pager}</>}
        </Loadable>
      </section>
      {showCreate && <CreateApplicationModal onClose={() => setShowCreate(false)} pageNotice={api} />}
    </div>
  );
}

/** Where someone is in a form of more than one part. */
function FormSteps({ at, names }: { at: number; names: string[] }) {
  return <ol className="form-steps" aria-label={`Step ${at + 1} of ${names.length}`}>{names.map((n, i) => <li key={n} aria-current={i === at ? "step" : undefined} className={i < at ? "form-step-done" : ""}><span>{i < at ? <Check size={12} /> : i + 1}</span>{n}</li>)}</ol>;
}
function CreateApplicationModal({ onClose, pageNotice }: { onClose: () => void; pageNotice: NoticeApi }) {
  const api = useNotice();
  const create = useRun(actions.createApplication, api);
  const products = useQuery(productsQuery);
  const offered = (products.data ?? []).filter((p) => p.active);
  const [step, setStep] = useState(0);
  const [client, setClient] = useState<{ id: string; label: string }>({ id: "", label: "" });
  const [productId, setProductId] = useState("");
  const [amount, setAmount] = useState("");
  const [purpose, setPurpose] = useState("");
  const product: Product | undefined = offered.find((p) => p.id === productId);
  const value = Number(amount);
  const outOfRange = product && amount !== "" && (value < product.minAmount || value > product.maxAmount);
  const ready = Boolean(product) && value > 0 && !outOfRange;
  const [asked, setAsked] = useState(0);
  useEffect(() => { const t = setTimeout(() => setAsked(ready ? value : 0), 300); return () => clearTimeout(t); }, [ready, value]);
  const quote = useQuery({ ...quoteQuery(productId, asked, kampalaToday()), enabled: has("quote") && asked > 0 && step === 1 });
  return (
    <Modal title="New application" eyebrow="Lending" onClose={onClose} api={api}>
      <form className="modal-form" onSubmit={(e) => { e.preventDefault(); if (step === 0) { if (client.id && productId) setStep(1); return; } create.run({ clientId: client.id, productId, requestedAmount: value, ...(has("risk") ? { purpose } : {}) }, "", () => { pageNotice.ok("Application created as a draft."); onClose(); }); }}>
        <FormSteps at={step} names={["Client and product", "Amount"]} />
        {step === 0 ? <>
          <ClientPicker label="Client" required placeholder="Search by name, reference or phone" value={client.id} chosen={client.label} onChange={(id, o) => setClient({ id, label: o?.label ?? "" })} testId="select-application-client" />
          <Picker label="Product" required placeholder="Search loan products" value={productId} onChange={setProductId} options={offered.map((p) => ({ id: p.id, label: p.name, sub: `${p.installments} x ${p.cycleDays} days · ${p.monthlyRate}% a month${p.termsConfirmed ? "" : " · needs confirmation"}` }))} testId="select-application-product" />
          {product && !product.termsConfirmed && <p className="field-hint">These terms are placeholders that still need confirmation.</p>}
        </> : <>
          <div className="summary-line"><span>{client.label}</span><b>{product?.name}</b></div>
          <Field label="Requested amount"><div className="input-prefix"><span>UGX</span><AmountInput placeholder="e.g. 500,000" value={amount} onChange={setAmount} required aria-invalid={Boolean(outOfRange)} data-testid="input-application-amount" /></div></Field>
          {product && <p className={outOfRange ? "field-error" : "field-hint"} role={outOfRange ? "alert" : undefined}>{product.name} allows {money(product.minAmount)} to {money(product.maxAmount)}.</p>}
          {has("risk") && <Field label="What the loan is for (optional)"><input value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="e.g. Restock the shop" maxLength={120} data-testid="input-application-purpose" /></Field>}
          {ready && quote.data && <div className="summary-line" data-testid="application-quote"><span>{quote.data.schedule.length} payments of {money(quote.data.schedule[0]?.total)}</span><b>{money(quote.data.totalToRepay)} to repay</b></div>}
        </>}
        <div className="modal-actions">
          {step === 0 ? <button type="button" className="button button-ghost" onClick={onClose} data-testid="button-cancel-application">Cancel</button> : <button type="button" className="button button-ghost" onClick={() => { api.clear(); setStep(0); }} data-testid="button-application-back">Back</button>}
          {step === 0 ? <button type="submit" className="button button-primary" disabled={!client.id || !productId} data-testid="button-application-next">Next <ArrowRight size={15} /></button>
            : <button type="submit" className="button button-primary" disabled={create.pending || !ready} data-testid="button-submit-application">{create.pending && <Loader2 className="spin" size={15} />} Create application</button>}
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- Clients
export function ClientsPage({ kycQueue = false }: { kycQueue?: boolean }) {
  const { can } = useRoles();
  const api = useNotice();
  const { search, set } = useListState();
  const list = usePage("clients", { q: search.q, status: kycQueue ? "unverified" : undefined }, 24), n = list.counts;
  const [showCreate, setShowCreate] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const fresh = useOne("clients", openId), open = fresh ?? (list.rows.data ?? []).find((c) => c.id === openId);
  return (
    <div className="content-stack">
      <PageIntro title={kycQueue ? "Identity checks" : "Clients"} action={!kycQueue && can("addClient") ? <button className="button button-primary" onClick={() => setShowCreate(true)} data-testid="button-new-client"><Plus size={16} /> Add client</button> : undefined} />
      <Notice api={api} />
      {!n ? <StatSkeleton count={kycQueue ? 3 : 4} failed={list.result.isError} /> : kycQueue
        ? <StatRow items={[{ label: "waiting for a decision", value: n["submitted"], tone: "warning" }, { label: "documents not sent", value: n["pending"], tone: "info" }, { label: "rejected", value: n["rejected"], tone: "danger" }]} />
        : <StatRow items={[{ label: "clients", value: n["all"], tone: "info" }, { label: "identity verified", value: n["verified"], tone: "info" }, { label: "repaying on time", value: n["onTime"], tone: "success" }, { label: "behind on payments", value: n["behind"], tone: "danger" }]} />}
      <section className="panel">
        <div className="toolbar">
          <SearchField label="Search clients" placeholder="Search by name, reference, phone or place" value={search.q ?? ""} onSearch={(q) => set({ q })} busy={list.searching} testId="input-search-clients" />
          <span className="result-count" role="status">{list.result.data ? `${list.total.toLocaleString("en-UG")} ${list.total === 1 ? "client" : "clients"}` : ""}</span>
        </div>
        <Loadable query={list.rows} shape="cards"
          empty={search.q ? <NoMatch what="client" clear={() => set({ q: undefined })} /> : <EmptyState title={kycQueue ? "No identity checks waiting" : "No clients yet"} detail={kycQueue ? "Clients appear here until their identity is verified." : "Add the first client to get started."} />}>
          {(rows) => (
            <><div className="client-grid">
              {rows.map((c) => (
                <article className="client-card" key={c.id} onClick={() => setOpenId(c.id)} data-testid={`card-client-${c.externalRef}`}>
                  <div className="client-card-top"><div className="avatar avatar-large">{initials(c.displayName)}</div><StatusPill value={c.kycStatus} /></div>
                  <h3>{c.displayName}</h3>
                  <span className="mono-sub">{c.externalRef}</span>
                  <div className="client-location"><MapPin size={14} /> {c.location}</div>
                  <div className="client-card-foot"><span>Joined {dateLabel(c.createdAt)}</span><button className="text-link" onClick={(e) => { e.stopPropagation(); setOpenId(c.id); }} data-testid={`button-view-client-${c.externalRef}`}>View record <ArrowRight size={13} /></button></div>
                </article>
              ))}
            </div>{list.pager}</>
          )}
        </Loadable>
      </section>
      {showCreate && <CreateClientModal onClose={() => setShowCreate(false)} pageNotice={api} />}
      {open && <ClientDrawer client={open} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function CreateClientModal({ onClose, pageNotice }: { onClose: () => void; pageNotice: NoticeApi }) {
  const api = useNotice();
  const create = useRun(actions.registerClient, api);
  const [form, setForm] = useState({ displayName: "", externalRef: "", location: "", phone: "", nationalId: "" });
  const put = (key: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [key]: v }));
  return (
    <Modal title="Add a client" eyebrow="Clients" onClose={onClose} api={api}>
      <form className="modal-form" onSubmit={(e) => { e.preventDefault(); create.run(form, "", () => { pageNotice.ok(`${form.displayName} was added.`); onClose(); }); }}>
        <fieldset className="field-group"><legend>Client</legend>
          <Field label="Full name"><input value={form.displayName} onChange={(e) => put("displayName")(e.target.value)} minLength={2} required placeholder="e.g. Amina Namatovu" autoComplete="off" data-testid="input-client-displayName" /></Field>
          <div className="form-grid">
            <Field label="Client reference"><input value={form.externalRef} onChange={(e) => put("externalRef")(e.target.value.toUpperCase())} minLength={2} required placeholder="e.g. UPF-1048" autoComplete="off" autoCapitalize="characters" data-testid="input-client-externalRef" /></Field>
            <Field label="National ID number (optional)"><input value={form.nationalId} onChange={(e) => put("nationalId")(e.target.value.toUpperCase())} maxLength={14} placeholder="e.g. CM90012345ABCD" autoComplete="off" autoCapitalize="characters" data-testid="input-client-nationalId" /></Field>
          </div>
        </fieldset>
        <fieldset className="field-group"><legend>Contact</legend>
          <div className="form-grid">
            <Field label="Phone (optional)"><PhoneInput value={form.phone} onChange={put("phone")} data-testid="input-client-phone" /></Field>
            <Field label="Location"><input value={form.location} onChange={(e) => put("location")(e.target.value)} minLength={2} required placeholder="e.g. Kawempe" autoComplete="off" data-testid="input-client-location" /></Field>
          </div>
        </fieldset>
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose} data-testid="button-cancel-client">Cancel</button>
          <button type="submit" className="button button-primary" disabled={create.pending} data-testid="button-submit-client">{create.pending && <Loader2 className="spin" size={15} />} Save client</button>
        </div>
      </form>
    </Modal>
  );
}

/** Shown when a search finds nothing, with a way back to the whole list. */
export function NoMatch({ what, clear }: { what: string; clear: () => void }) {
  return <EmptyState title="No matches found" detail={`No ${what} matches what you typed. Check the spelling or try part of a name or number.`} action={<button type="button" className="button button-outline" onClick={clear} data-testid="button-clear-search">Clear search</button>} />;
}

/** Identity documents for one client: send, verify or reject. */
export function KycPanel({ client, api }: { client: Client; api: NoticeApi }) {
  const { can, me } = useRoles();
  const submit = useRun(actions.submitKyc, api);
  const decide = useRun(actions.decideKyc, api);
  const [doc, setDoc] = useState({ type: "National ID", ref: "", file: "", expires: "" });
  const [rejecting, setRejecting] = useState(false);
  const otherChecker = useRule("distinct_kyc_decider");
  const ownSubmission = otherChecker && client.kycSubmittedBy === me?.userId;
  const files = has("documents");
  return (
    <div className="drawer-loan" data-testid="kyc-panel">
      <div className="drawer-loan-top"><strong>{client.kycDocumentType ?? "No document on file"}</strong><StatusPill value={client.kycStatus} /></div>
      {client.kycDocumentRef && <span className="mono-sub">{client.kycDocumentRef}</span>}
      {client.kycNote && <span>Note: {client.kycNote}</span>}
      {(client.kycStatus === "pending" || client.kycStatus === "rejected") && (can("submitKyc") ? (
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); submit.run({ clientId: client.id, documentType: doc.type, documentRef: doc.ref, ...(files && doc.file ? { fileName: doc.file } : {}), ...(files && doc.expires ? { expiresOn: doc.expires } : {}) }, "Documents sent for checking."); }}>
          <Field label="Document"><select value={doc.type} onChange={(e) => setDoc((d) => ({ ...d, type: e.target.value }))} data-testid="select-kyc-type"><option>National ID</option><option>Passport</option><option>Driving permit</option><option>LC1 letter</option></select></Field>
          <Field label="Document number"><input value={doc.ref} onChange={(e) => setDoc((d) => ({ ...d, ref: e.target.value }))} required minLength={3} data-testid="input-kyc-ref" /></Field>
          {files && <Field label="Expiry date (optional)"><input type="date" value={doc.expires} onChange={(e) => setDoc((d) => ({ ...d, expires: e.target.value }))} data-testid="input-kyc-expires" /></Field>}
          {files && <Field label="Photo or scan (optional)"><input type="file" accept="image/*,.pdf" onChange={(e) => setDoc((d) => ({ ...d, file: e.target.files?.[0]?.name ?? "" }))} data-testid="input-kyc-file" /><small className="field-hint">Demo data keeps the file name only.</small></Field>}
          <button className="button button-small button-primary" disabled={submit.pending || doc.ref.trim().length < 3} data-testid="button-submit-kyc">Send for checking</button>
        </form>
      ) : <span className="field-hint">A loan officer needs to send this client's documents.</span>)}
      {client.kycStatus === "submitted" && (can("decideKyc") ? (ownSubmission ? <span className="field-hint">You sent these documents, so someone else must check them.</span> : (
        <span className="row-actions row-actions-start">
          <button className="button button-small button-primary" disabled={decide.pending} onClick={() => decide.run({ clientId: client.id, approve: true, note: "" }, "Identity verified.")} data-testid="button-verify-kyc"><Check size={14} /> Verify</button>
          <button className="button button-small button-ghost" onClick={() => setRejecting(true)} data-testid="button-reject-kyc">Reject</button>
        </span>
      )) : <span className="field-hint">Waiting for a manager to check.</span>)}
      {rejecting && <ReasonModal title="Reject identity documents" eyebrow={client.externalRef} label="Reason" confirm="Reject" pending={decide.pending} api={api} onClose={() => setRejecting(false)}
        onSubmit={(note) => decide.run({ clientId: client.id, approve: false, note }, "Documents rejected.", () => setRejecting(false))} />}
    </div>
  );
}

export function LoanCard({ loan: l }: { loan: Loan }) {
  return (
    <div className="drawer-loan">
      <div className="drawer-loan-top">{has("clientRecord") ? <Link to="/loans/$loanId" params={{ loanId: l.id }} className="record-link">{l.productName}</Link> : <strong>{l.productName}</strong>}<StatusPill value={l.status} /></div>
      <span className="mono-sub">{l.ref} · next due {dateLabel(l.nextDueOn)}</span>
      <span>{money(l.totalOutstanding)} left · {money(l.principalAmount)} lent</span>
      <div className="progress"><span className={l.status === "overdue" || l.status === "written_off" ? "fill-danger" : "fill-success"} style={{ width: `${l.principalAmount ? (1 - (l.outstandingPrincipal + l.writtenOff) / l.principalAmount) * 100 : 0}%` }} /></div>
    </div>
  );
}

function ClientDrawer({ client, onClose }: { client: Client; onClose: () => void }) {
  const api = useNotice();
  const own = useQuery(pageQuery("loans", { clientId: client.id, limit: 50 })), payments = useQuery(pageQuery("payments", { clientId: client.id, limit: 200 }));
  const loans = own.data?.rows ?? [], mine = payments.data?.rows ?? [];
  const repaid = payments.data?.amount ?? 0;
  const owes = loans.reduce((s, l) => s + l.totalOutstanding, 0);
  const overdueAmount = loans.filter((l) => l.status === "overdue").reduce((s, l) => s + l.totalOutstanding, 0);
  const nextDue = loans.map((l) => l.nextDueOn).filter((d): d is string => Boolean(d)).sort()[0];
  return (
    <Drawer label={client.displayName} onClose={onClose}>
        <div className="drawer-head"><div className="avatar avatar-large">{initials(client.displayName)}</div><div><h2>{client.displayName}</h2><span className="mono-sub">{client.externalRef} · {client.location}</span></div><button className="icon-button" onClick={onClose} aria-label="Close client"><X size={18} /></button></div>
        <Notice api={api} />
        {has("clientRecord") && <Link to="/clients/$clientId" params={{ clientId: client.id }} className="button button-outline" data-testid="link-client-record">Open full record <ArrowRight size={14} /></Link>}
        <StatRow items={[{ label: "Still owes", value: money(owes) }, { label: "Overdue", value: money(overdueAmount) }, { label: "Next due", value: dateLabel(nextDue) }, { label: "Total repaid", value: money(repaid) }]} />

        <h3 className="panel-title">Identity check</h3>
        <KycPanel client={client} api={api} />

        <h3 className="panel-title">Loans{loans.length ? ` (${loans.length})` : ""}</h3>
        {loans.length ? loans.map((l) => <LoanCard key={l.id} loan={l} />) : <p className="signal-empty">No loans yet.</p>}
        {mine.length > 0 && <><h3 className="panel-title">Recent payments</h3>
          <ul className="simple-list" data-testid="client-payments">{mine.slice(0, 8).map((p) => <li key={p.id}><div className="row"><span className={`dot fill-${p.status === "reversed" ? "danger" : "success"}`} /><div><strong>{p.ref}</strong><small>{timeLabel(p.recordedAt)}{p.status === "reversed" ? " · reversed" : ""}</small></div><b>{money(p.amount)}</b></div></li>)}</ul></>}
        <span className="field-hint">Client since {dateLabel(client.createdAt)}{client.phone ? ` · ${client.phone}` : ""}</span>
    </Drawer>
  );
}

// ---------------------------------------------------------------- Collections and loan record
export function CollectionsPage() {
  const { can } = useRoles();
  const api = useNotice();
  const { search, set } = useListState();
  const summary = useQuery(summaryQuery);
  const [recordFor, setRecordFor] = useState<Loan | null | undefined>(undefined);
  const [openId, setOpenId] = useState<string | null>(null);
  const filter = search.status === "overdue" || search.status === "closed" ? search.status : "open";
  const list = usePage("loans", { q: search.q, status: filter, sort: "due" });
  const s = summary.data;
  const fresh = useOne("loans", openId), open = fresh ?? (list.rows.data ?? []).find((l) => l.id === openId);
  const collect = useCollect();
  const [receipt, setReceipt] = useState<string | null>(null);
  return (
    <div className="content-stack">
      <PageIntro title="Collections" action={can("recordPayment") ? <button className="button button-primary" onClick={() => setRecordFor(null)} data-testid="button-record-collection"><Plus size={16} /> Record payment</button> : undefined} />
      <Notice api={api} />
      {!s && <StatSkeleton count={4} failed={summary.isError} />}
      {s && <StatRow items={[{ label: "overdue", value: s.overdue_count, tone: "danger" }, { label: "due in 7 days", value: s.due_this_week, tone: "warning" }, { label: "on track", value: s.open_loans - s.overdue_count, tone: "success" }, { label: "collected this month", value: compactMoney(s.collected_this_month) }]} />}
      <section className="panel">
        <div className="toolbar toolbar-wrap">
          <SearchField label="Search loans" placeholder="Search by client name, loan reference or phone" value={search.q ?? ""} onSearch={(q) => set({ q })} busy={list.searching} testId="input-search-collections" />
          <div className="filter-tabs">{(["open", "overdue", "closed"] as const).map((f) => <button key={f} className={`filter-tab ${filter === f ? "filter-tab-active" : ""}`} aria-pressed={filter === f} onClick={() => set({ status: f === "open" ? undefined : f })} data-testid={`button-loans-${f}`}>{f === "open" ? "Open" : f === "overdue" ? "Overdue" : "Closed"}</button>)}</div>
        </div>
        <Loadable query={list.rows} empty={search.q ? <NoMatch what="loan" clear={() => set({ q: undefined })} /> : <EmptyState title="No loans in this view" detail="Loans appear here once they are paid out." />}>
          {(rows) => (<>
            <TableWrap>
              <table className="data-table">
                <thead><tr><th>Client</th><th>Product</th><th className="text-right">Still owed</th><th>Next due</th><th>Status</th><th className="text-right">Action</th></tr></thead>
                <tbody>
                  {rows.map((l) => (
                    <tr key={l.id} className={l.status === "overdue" ? "row-overdue" : ""} data-testid={`row-loan-${l.ref}`}>
                      <td><div className="person-cell"><div className="avatar avatar-teal">{initials(l.clientName)}</div><div><strong>{l.clientName}</strong><span className="mono-sub">{l.ref}</span></div></div></td>
                      <td>{l.productName}</td>
                      <td className="font-data text-right">{money(l.totalOutstanding)}</td>
                      <td>{l.nextDueOn ? `${dateLabel(l.nextDueOn)} · ${money(l.nextDueAmount)}` : "—"}</td>
                      <td><StatusPill value={l.status} />{l.status === "overdue" && <small className="mono-sub"> {l.daysOverdue} days</small>}</td>
                      <td className="text-right"><span className="row-actions">
                        {collect(l) && <button className="button button-small button-primary" onClick={() => setRecordFor(l)} data-testid={`button-pay-${l.ref}`}>Pay</button>}
                        <button className="button button-small button-outline" onClick={() => setOpenId(l.id)} data-testid={`button-open-loan-${l.ref}`}>Open</button>
                      </span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
            {list.pager}</>
          )}
        </Loadable>
      </section>
      {recordFor !== undefined && <RecordPaymentModal loan={recordFor} onClose={() => setRecordFor(undefined)} pageNotice={api} onReceipt={setReceipt} />}
      {receipt && <ReceiptModal paymentId={receipt} onClose={() => setReceipt(null)} />}
      {open && <LoanDrawer loan={open} onClose={() => setOpenId(null)} />}
    </div>
  );
}

export function RecordPaymentModal({ loan: given, onClose, pageNotice, onReceipt }: { loan: Loan | null; onClose: () => void; pageNotice: NoticeApi; onReceipt?: (paymentId: string) => void }) {
  const api = useNotice();
  const record = useRun(actions.recordPayment, api);
  const [requestKey] = useState(newRequestKey);
  const [loanId, setLoanId] = useState(given?.id ?? "");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<Method>("mobile_money");
  const mine = useOnlyMine(), fresh = useOne("loans", loanId || null), loan = fresh ?? (given?.id === loanId ? given : undefined);
  const value = Number(amount);
  return (
    <Modal title="Record a payment" eyebrow="Collections" onClose={onClose} api={api}>
      <form className="modal-form" onSubmit={(e) => { e.preventDefault(); if (loan) record.run({ loanId, amount: value, method, requestKey }, (r) => { if (has("clientRecord") && r && typeof r === "object" && "paymentId" in r) onReceipt?.(String(r.paymentId)); return ""; }, () => { pageNotice.ok(`${money(value)} recorded for ${loan.clientName}.`); onClose(); }); }}>
        <LoanPicker label="Loan" required placeholder="Search by client name, loan reference or phone" value={loanId} chosen={loan ? `${loan.clientName} · ${loan.ref}` : ""} filter={{ status: "open", ...(mine ? { assignedTo: mine } : {}) }} onChange={setLoanId} testId="select-collection-loan" />
        {loan && <div className="summary-line"><span>Still owed</span><b>{money(loan.totalOutstanding)}</b></div>}
        {loan && loan.nextDueAmount !== null && <div className="row-actions row-actions-start"><button type="button" className="button button-small button-outline" onClick={() => setAmount(String(loan.nextDueAmount))} data-testid="button-amount-due">Next due {money(loan.nextDueAmount)}</button><button type="button" className="button button-small button-outline" onClick={() => setAmount(String(loan.totalOutstanding))}>Everything owed</button></div>}
        <Field label="Amount received"><div className="input-prefix"><span>UGX</span><AmountInput  value={amount} onChange={setAmount} required placeholder="e.g. 250,000" data-testid="input-collection-amount" /></div></Field>
        <MethodPicker method={method} onChange={setMethod} />
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose} data-testid="button-cancel-collection">Cancel</button>
          <button type="submit" className="button button-primary" disabled={record.pending || !loan || value <= 0 || !Number.isInteger(value)} data-testid="button-submit-collection">{record.pending && <Loader2 className="spin" size={15} />} Record payment</button>
        </div>
      </form>
    </Modal>
  );
}

export function LoanSchedule({ statement: s }: { statement: Statement }) {
  return (
    <TableWrap><table className="data-table data-table-compact" data-testid="table-schedule">
      <thead><tr><th>#</th><th>Date</th><th className="text-right">Amount due</th><th className="text-right">Paid</th><th>State</th></tr></thead>
      <tbody>{s.schedule.map((i) => <tr key={i.id} className={i.state === "overdue" ? "row-overdue" : ""}><td>{i.seq}</td><td>{dateLabel(i.due_on)}</td><td className="font-data text-right">{money(i.amount_due)}</td><td className="font-data text-right">{money(i.amount_paid)}</td><td><StatusPill value={i.state} /></td></tr>)}</tbody>
    </table></TableWrap>
  );
}

/** Payments on one loan, with receipts and the reversal steps. */
export function LoanPayments({ statement: s, api }: { statement: Statement; api: NoticeApi }) {
  const { can, me } = useRoles();
  const requests = useQuery(reversalRequestsQuery);
  const directory = useQuery(directoryQuery);
  const reverse = useRun(actions.reversePayment, api);
  const [reversing, setReversing] = useState<{ id: string; ref: string; key: string } | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  if (!s.payments.length) return <p className="signal-empty">No payments yet.</p>;
  return (
    <>
      <TableWrap><table className="data-table data-table-compact" data-testid="table-payments">
        <thead><tr><th>Receipt</th><th>Date</th><th className="text-right">Amount</th><th className="text-right">Paid to date</th><th /></tr></thead>
        <tbody>{s.payments.map((p) => (
          <tr key={p.id}>
            <td>{has("clientRecord") ? <button type="button" className="record-link" onClick={() => setReceipt(p.id)} data-testid={`button-receipt-${p.ref}`}>{p.ref}</button> : <span className="mono-sub">{p.ref}</span>} {p.status === "reversed" && <StatusPill value="reversed" />}</td>
            <td>{timeLabel(p.recorded_at)}</td>
            <td className="font-data text-right">{money(p.amount)}</td>
            <td className="font-data text-right">{money(p.paid_to_date)}</td>
            <td className="text-right">{p.status === "posted" && (() => {
              const asked = requests.data?.find((r) => r.paymentId === p.id);
              if (asked) {
                const who = directory.data?.[asked.requestedBy] ?? "a colleague";
                if (!can("reversePayment") || asked.requestedBy === me?.userId) return <span className="muted-action" data-testid={`reversal-waiting-${p.ref}`}>Reversal asked for · needs a second approver</span>;
                return <button className="button button-small button-primary" disabled={reverse.pending} title={`${who}: ${asked.reason}`} onClick={() => reverse.run({ paymentId: p.id, reason: asked.reason, requestKey: newRequestKey() }, `${p.ref} was reversed. The original entry is kept.`)} data-testid={`button-confirm-reversal-${p.ref}`}>Confirm reversal</button>;
              }
              if (!can("reversePayment")) return null;
              return p.reconciliation_id ? <span className="muted-action">Reconciled</span> : <button className="button button-small button-ghost" onClick={() => { api.clear(); setReversing({ id: p.id, ref: p.ref, key: newRequestKey() }); }} data-testid={`button-reverse-${p.ref}`}>Reverse</button>;
            })()}</td>
          </tr>
        ))}</tbody>
      </table></TableWrap>
      {reversing && <ReasonModal title="Reverse payment" eyebrow={reversing.ref} label="Reason for the reversal" confirm="Reverse payment" pending={reverse.pending} api={api} onClose={() => setReversing(null)}
        onSubmit={(reason) => reverse.run({ paymentId: reversing.id, reason, requestKey: reversing.key }, (r) => r.status === "pending" ? `Reversal of ${reversing.ref} asked for. A different approver must confirm it.` : `${reversing.ref} was reversed. The original entry is kept.`, () => setReversing(null))} />}
      {receipt && <ReceiptModal paymentId={receipt} onClose={() => setReceipt(null)} />}
    </>
  );
}

export function WriteOffButton({ loan, api }: { loan: Loan; api: NoticeApi }) {
  const { can } = useRoles();
  const writeOff = useRun(actions.writeOff, api);
  const [key, setKey] = useState<string | null>(null);
  if (!can("writeOff") || loan.status !== "overdue") return null;
  return (
    <>
      <button className="button button-outline" onClick={() => { api.clear(); setKey(newRequestKey()); }} data-testid="button-write-off">Write off loan</button>
      {key && <ReasonModal title="Write off loan" eyebrow={loan.ref} label="Reason for the write-off" confirm="Write off" pending={writeOff.pending} api={api} onClose={() => setKey(null)}
        onSubmit={(reason) => writeOff.run({ loanId: loan.id, reason, requestKey: key }, `${loan.ref} was written off.`, () => setKey(null))} />}
    </>
  );
}

export function LoanDrawer({ loan, onClose }: { loan: Loan; onClose: () => void }) {
  const api = useNotice();
  const statement = useQuery(statementQuery(loan.id));
  const s = statement.data;
  return (
    <Drawer label={`Loan ${loan.ref}`} wide onClose={onClose}>
        <div className="drawer-head"><div className="avatar avatar-large avatar-teal">{initials(loan.clientName)}</div><div><h2>{loan.clientName}</h2><span className="mono-sub">{loan.ref} · {loan.productName}</span></div><button className="icon-button" onClick={onClose} aria-label="Close loan"><X size={18} /></button></div>
        <Notice api={api} />
        {has("clientRecord") && <Link to="/loans/$loanId" params={{ loanId: loan.id }} className="button button-outline" data-testid="link-loan-record">Open full record <ArrowRight size={14} /></Link>}
        <StatRow items={[{ label: "Principal owed", value: money(loan.outstandingPrincipal) }, { label: "Interest owed", value: money(loan.outstandingInterest) }, { label: "Penalties owed", value: money(loan.outstandingPenalty) }, { label: "Status", value: <StatusPill value={loan.status} /> }]} />
        <span className="field-hint">{money(loan.principalAmount)} lent on {dateLabel(loan.disbursedAt)} · interest {money(loan.interestTotal)}{s ? ` · as at ${timeLabel(s.as_at)}` : ""}</span>

        <h3 className="panel-title">Repayment schedule</h3>
        {statement.isError ? <ErrorState onRetry={() => statement.refetch()} /> : !s ? <Skeleton className="h-24" /> : <LoanSchedule statement={s} />}

        <h3 className="panel-title">Payments</h3>
        {s && <LoanPayments statement={s} api={api} />}
        {s?.write_off && <p className="field-hint">Written off {dateLabel(s.write_off.created_at)}: {money(s.write_off.principal_written_off)} · {s.write_off.reason}</p>}
        <WriteOffButton loan={loan} api={api} />
    </Drawer>
  );
}
