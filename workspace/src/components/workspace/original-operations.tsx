// Overview, identity checks, collections, assignments, reconciliation, products, notifications and settings, read from original Upfund.
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { originalApi, toApiError } from "@/lib/workspace";
import { hostConfig } from "@/lib/api/upfund/config";
import { newlyOverdue } from "@/lib/overdue-summary";
import { SearchField } from "./lists";
import { OverdueSummary } from "./overdue-summary";
import { Action, amount, cell, counted, fromOriginalAddress, NativeTable, Pager, RecordLink, roleIs, Section, State, Tabs, text, useOriginal, useOriginalSearch, type ScreenProps } from "./original-parts";
import { payable } from "./original-forms";
import { queueCount, useCounts } from "./original-records";
import { compactMoney, dateLabel, EmptyState, kampalaToday, money, PageIntro, relativeTime, StatRow } from "./ui";

/** Links to the original app for the one thing it does that this one does not: saving collections on a phone without a connection. */
export function ClassicLink({ to = "", children }: { to?: string; children: string }) {
  const host = hostConfig();
  return host.status === "ready" && host.classicUrl ? <a className="text-link" href={`${host.classicUrl.replace(/\/$/, "")}/${to}`}>{children}</a> : null;
}

// ---------------------------------------------------------------- Overview
interface Card { label: string; hint: string; section: string; queue?: string; module: "applications" | "loans" | "payments"; count: string; tone: "danger" | "warning" | "info" }
const card = (label: string, hint: string, section: string, module: Card["module"], count: string, tone: Card["tone"], queue?: string): Card => ({ label, hint, section, module, count, tone, ...(queue ? { queue } : {}) });
// The same work queues the original shows each role on its own first screen.
const cards = {
  lead: [card("Overdue loans", "Past their due date", "loans", "loans", "overdue", "danger", "overdue"), card("Due today", "Instalments falling due", "loans", "loans", "due_today", "warning", "due_today"), card("Applications in review", "Waiting for a decision", "approvals", "applications", "in_review", "warning"), card("Ready to pay out", "Approved, not yet paid", "payouts", "loans", "approved", "info"), card("Waiting for a batch", "Payments to reconcile", "payments", "payments", "pending_reconciliation", "warning", "pending_reconciliation")],
  officer: [card("Overdue loans", "Your clients past their due date", "loans", "loans", "overdue", "danger", "overdue"), card("Due today", "Your clients' instalments", "loans", "loans", "due_today", "warning", "due_today"), card("Your drafts", "Not submitted yet", "applications", "applications", "draft", "info", "draft"), card("Your applications in review", "Waiting for a decision", "applications", "applications", "in_review", "warning", "in_review")],
  collector: [card("Overdue loans", "Your clients past their due date", "loans", "loans", "overdue", "danger", "overdue"), card("Due today", "On your route", "loans", "loans", "due_today", "warning", "due_today")],
  accountant: [card("Waiting for a batch", "Payments to reconcile", "payments", "payments", "pending_reconciliation", "warning", "pending_reconciliation"), card("Recorded", "Not verified yet", "payments", "payments", "recorded", "warning", "recorded"), card("Reversed", "Payments put back", "payments", "payments", "reversed", "danger", "reversed")],
  client: [card("Applications in review", "Waiting for a decision", "applications", "applications", "in_review", "warning", "in_review"), card("Active loans", "Loans you are repaying", "loans", "loans", "active", "info", "active")],
} satisfies Record<string, Card[]>;

export function OriginalOverview({ me, open }: ScreenProps) {
  const lead = roleIs(me, "admin", "manager"), marketing = roleIs(me, "marketing"), collector = roleIs(me, "collector");
  const portal = useOriginal(["portal"], (a) => a.portal(), !collector), counts = useCounts(!marketing), report = useOriginal(["report", "overview"], (a) => a.managerReport(), lead);
  const work = lead ? cards.lead : roleIs(me, "officer") ? cards.officer : collector ? cards.collector : roleIs(me, "accountant") ? cards.accountant : roleIs(me, "client") ? cards.client : [];
  const waiting = work.map((c) => ({ ...c, n: queueCount(counts.data, c.module, c.count) })), r = report.data?.summary, m = portal.data?.metrics;
  return (
    <div className="home">
      {lead && <State query={report} shape="cards" rows={1}>{(d) => (
        <section className="balance-card" aria-label="Portfolio">
          <span className="small-label">Principal owed</span><strong className="balance-value" data-testid="portfolio-principal">{money(d.summary.portfolioOutstanding)}</strong>
          <small>{counted(d.summary.activeLoans, "active loan")} · {dateLabel(d.filters.asOf)}</small>
          <div className="stat-row">
            <div className="stat"><span>Collected of what fell due</span><b>{compactMoney(d.summary.realizedDueAmount)}</b><small>of {compactMoney(d.summary.scheduledAmount)}, {dateLabel(d.filters.from)} to {dateLabel(d.filters.to)}</small></div>
            <div className="stat"><span>Paid out</span><b>{compactMoney(d.summary.disbursementAmount)}</b><small>{counted(d.summary.disbursementCount, "loan")}</small></div>
          </div>
        </section>)}</State>}
      {!lead && !collector && <State query={portal} shape="cards" rows={1}>{(d) => (
        <section className="balance-card" aria-label="Portfolio"><span className="small-label">{roleIs(me, "client") ? "Principal you owe" : "Principal owed"}</span><strong className="balance-value" data-testid="portfolio-principal">{money(d.metrics.outstandingPrincipal)}</strong><small>{counted(d.metrics.activeLoans, "active loan")}</small></section>)}</State>}
      {(r || m) && <StatRow items={lead && r ? [
        { label: "PAR 30", value: `${(r.par30.ratio * 100).toFixed(1)}%`, sub: money(r.par30.amount), tone: r.par30.amount ? "danger" : "success" }, { label: "PAR 90", value: `${(r.par90.ratio * 100).toFixed(1)}%`, sub: money(r.par90.amount), tone: r.par90.amount ? "danger" : "success" },
        { label: "Clients", value: m?.clients ?? "…" }, { label: "Applications", value: m?.applications ?? "…" },
      ] : m ? [{ label: "Clients", value: m.clients }, { label: "Applications", value: m.applications }, { label: "Submitted", value: m.submittedApplications }, { label: "Loan products", value: m.products }] : []} />}
      {roleIs(me, "admin", "manager", "officer", "collector") && <NewOverdue me={me} />}
      {work.length > 0 && <Section title="To do"><State query={counts} shape="list">{() => waiting.every((c) => !c.n) ? <p className="list-empty">Nothing is waiting for you.</p> : <ul className="simple-list">{waiting.filter((c) => c.n).map((c) => <li key={c.label}><Link to="/upfund" search={{ section: c.section, ...(c.queue ? { queue: c.queue } : {}) }}><span className={`dot dot-${c.tone}`} /><span><strong>{c.label}</strong><small>{c.hint}</small></span><b>{c.n}</b></Link></li>)}</ul>}</State></Section>}
      {collector && <AssignedLoans me={me} open={open} />}
      {marketing && <OriginalProducts me={me} open={open} plain />}
    </div>
  );
}

/** Upfund's own collector report is the only list with days late and the amount overdue. It covers one branch and assigned clients. */
function NewOverdue({ me }: { me: ScreenProps["me"] }) {
  const q = useOriginal(["new-overdue"], async (a) => (roleIs(me, "admin") && !a.scope.branchId ? null : (await a.collectorReport()).overdueWatchlist));
  if (q.data === null) return <Section title="New overdue loans"><p className="list-empty">Choose a branch in the menu to see its new overdue loans.</p></Section>;
  return <State query={q} shape="list">{(list) => {
    const all = (list ?? []).map((r) => ({ id: text(r["loanId"]), name: text(r["clientName"]), days: amount(r["daysOverdue"]) ?? 0, amount: amount(r["overdueAmount"]) ?? 0 }));
    return <OverdueSummary {...newlyOverdue(all)} note="Covers clients assigned to a collector." link={(r, children) => <Link to="/upfund" search={{ section: "loans", id: r.id }}>{children}</Link>} />;
  }}</State>;
}

// ---------------------------------------------------------------- Identity checks
export function OriginalKyc({ me, open }: ScreenProps) {
  const { search, set } = useOriginalSearch(), status = search.queue ?? "pending", q = useOriginal(["kyc", status], (a) => a.kycQueue(status === "all" ? undefined : status));
  return (
    <div className="content-stack"><PageIntro title="Identity checks" />
      <section className="panel list-card">
        <Tabs label="Status" value={status} onChange={(queue) => set({ queue: queue === "pending" ? undefined : queue })} tabs={[{ id: "pending", label: "Waiting" }, { id: "verified", label: "Verified" }, { id: "rejected", label: "Rejected" }, { id: "all", label: "All" }]} />
        <State query={q}>{(d) => <><NativeTable label="Identity checks" rows={d.items} columns={[["clientName", "Client"], ["clientRef", "Reference"], ["verificationMethod", "Checked by"], ["evidenceNotes", "What was seen"], ["status", "Status"]]} open={(r) => <div className="row-actions"><Action small action="clientKyc" me={me} open={open} label={roleIs(me, "officer") ? "Send evidence" : "Review"} initial={{ clientId: text(r["clientId"]), branchId: text(r["branchId"]), about: text(r["clientName"]) }} /><RecordLink section="clients" id={text(r["clientId"])} /></div>} />
          {d.items.length === 250 && <p className="panel-note">Upfund returns the first 250. Decide these to see more.</p>}</>}</State>
      </section>
      <p className="panel-note">An application has its own identity step. Open the application to move it on.</p>
    </div>
  );
}

// ---------------------------------------------------------------- Collections and field work
/** The original's own "assigned loans" list leaves out a loan that has been paid out but not yet repaid (status "disbursed"), although it takes
 * payments. A collector's loans list holds every loan of their assigned clients, so that is what a collector sees. */
function AssignedLoans({ me, open }: ScreenProps) {
  const collector = roleIs(me, "collector");
  const all = useOriginal(["loans", "mine"], (a) => a.list("loans", { pageSize: 100 }), collector), assigned = useOriginal(["assigned-loans"], (a) => a.assignedLoans(), !collector);
  const pay = (id: string, clientId: string, name: string) => <div className="row-actions"><Action small primary action="recordPayment" me={me} open={open} initial={{ "fixed:loanId": id, clientId, about: name }} /><RecordLink section="loans" id={id} /></div>;
  if (collector) return <Section title="Your clients"><State query={all}>{(d) => <><NativeTable label="Your clients" rows={d.items.filter((l) => payable.has(l.status))} columns={[["clientName", "Client"], ["outstandingPrincipal", "Principal left"], ["status", "Status"]]} empty="No loans to collect. A manager assigns clients to you." open={(r) => pay(text(r["id"]), text(r["clientId"]), text(r["clientName"]))} />{d.total > d.items.length && <p className="panel-note">The newest {d.items.length} of {d.total} loans are shown. Find the rest under Loans.</p>}</>}</State></Section>;
  return <Section title="Assigned to you"><State query={assigned}>{(d) => <NativeTable label="Assigned to you" rows={d.loans} columns={[["clientName", "Client"], ["routeCode", "Route"], ["outstandingPrincipal", "Principal left"]]} empty="No clients are assigned to you." open={(r) => pay(text(r["loanId"]), text(r["clientId"]), text(r["clientName"]))} />}</State><p className="panel-note">Upfund leaves a newly paid-out loan off this list until its first payment. Find it under Loans.</p></Section>;
}
export function OriginalCollections({ me, open }: ScreenProps) {
  const lead = roleIs(me, "admin", "manager"), q = useOriginal(["collections"], (a) => a.collections());
  return (
    <div className="content-stack"><PageIntro title="Collections" action={<Action action="recordPayment" me={me} open={open} primary />} />
      {!lead && <AssignedLoans me={me} open={open} />}
      <Section title="Sent from the field"><State query={q}>{(d) => <><NativeTable label="Sent from the field" rows={d.records} columns={[["clientName", "Client"], ["amount", "Received"], ["paymentMethod", "Method"], ["receiptReference", "Receipt"], ["capturedAt", "Taken"], ["status", "Status"]]} empty="No collections have been sent from the field." />{d.records.length === 100 && <p className="panel-note">Upfund returns the newest 100.</p>}</>}</State></Section>
      {lead && <FieldRecords />}
      <p className="panel-note">Saving a collection without a connection works in the original app only. <ClassicLink to="collections">Open offline capture</ClassicLink></p>
    </div>
  );
}
function FieldRecords() {
  const { search, set, page } = useOriginalSearch(), stale = search.queue === "stale", status = stale ? undefined : search.queue;
  const q = useOriginal(["field-records", page, search.q, search.queue], (a) => a.fieldRecords({ page, ...(search.q ? { q: search.q } : {}), ...(status ? { status } : {}), ...(stale ? { staleOnly: true } : {}) }));
  const s = q.data?.summary;
  return (
    <section className="panel list-card"><div className="section-head panel-title-pad"><h2 className="panel-title">All field records</h2></div>
      <Tabs label="Status" value={search.queue ?? ""} onChange={(id) => set({ queue: id || undefined })} tabs={[{ id: "", label: "All" }, { id: "pending_reconciliation", label: "Waiting for a batch" }, { id: "posted", label: "Posted" }, { id: "reversed", label: "Reversed" }, { id: "stale", label: "Not sent for 7 days", count: s?.stale }]} />
      <div className="toolbar"><SearchField label="Search field records" placeholder="Client name" value={search.q ?? ""} onSearch={(v) => set({ q: v || undefined })} /></div>
      <State query={q}>{(d) => <><NativeTable label="All field records" rows={d.items} columns={[["clientName", "Client"], ["collectorName", "Collector"], ["amount", "Received"], ["capturedAt", "Taken"], ["ageDays", "Days old"], ["status", "Status"]]} empty="No field records match." /><Pager total={d.total} page={page} size={d.pageSize} set={(p) => set({ page: p })} /></>}</State>
    </section>
  );
}
export function OriginalAssignments({ me, open }: ScreenProps) {
  const q = useOriginal(["assignments"], (a) => a.assignments());
  return (
    <div className="content-stack"><PageIntro title="Assignments" action={<Action action="createAssignment" me={me} open={open} primary />} />
      <State query={q}>{(d) => <>
        <StatRow items={[{ label: "Assigned clients", value: d.assignments.length, tone: "success" }, { label: "Not assigned", value: d.unassignedClients.length, tone: d.unassignedClients.length ? "warning" : "success" }, { label: "Officers and collectors", value: d.collectors.length }]} />
        <Section title="Assigned"><NativeTable label="Assigned" rows={d.assignments} columns={[["clientName", "Client"], ["officerName", "Officer or collector"], ["routeCode", "Route"], ["effectiveFrom", "From"], ["effectiveTo", "Last day"]]} empty="No clients are assigned yet." open={(r) => { const first = { assignmentId: text(r["id"]), routeCode: text(r["routeCode"]), about: text(r["clientName"]) }, from = text(r["effectiveFrom"]).slice(0, 10), today = kampalaToday(); return <div className="row-actions"><Action small action="updateAssignment" me={me} open={open} initial={first} /><Action small action="endAssignment" me={me} open={open} label="End" initial={from >= today ? { ...first, effectiveTo: from } : first} /></div>; }} /></Section>
        <Section title="Not assigned"><NativeTable label="Not assigned" rows={d.unassignedClients} columns={[["clientName", "Client"]]} empty="Every client has someone." open={(r) => <Action small action="createAssignment" me={me} open={open} label="Assign" initial={{ "fixed:clientId": text(r["clientId"]), about: text(r["clientName"]) }} />} /></Section>
      </>}</State>
    </div>
  );
}

// ---------------------------------------------------------------- Reconciliation
export function OriginalReconciliation({ me, open }: ScreenProps) {
  const q = useOriginal(["batches"], (a) => a.reconciliationQueue());
  return (
    <div className="content-stack"><PageIntro title="Reconciliation" action={<Action action="postBatch" me={me} open={open} primary />} />
      <Section title="To review"><State query={q}>{(d) => (
        <NativeTable label="To review" rows={d.batches} columns={[["batchReference", "Batch"], ["submittedByName", "Submitted by"], ["expectedAmount", "Expected"], ["recordedAmount", "Recorded"], ["submittedAmount", "Handed in"], ["variance", "Difference"]]} empty="No batches are waiting for review." open={(r) => {
          if (r["submittedBy"] === me.userId) return <span className="muted-action">Someone else must review this</span>;
          const payments = Array.isArray(r["payments"]) ? (r["payments"] as Record<string, unknown>[]).map((p) => text(p["paymentId"])).join("\n") : "";
          return <Action small action="decideBatch" me={me} open={open} label="Review" initial={{ ...Object.fromEntries(["branchId", "batchReference", "expectedAmount", "recordedAmount", "submittedAmount"].map((k) => [k, text(r[k])])), paymentIds: payments, about: `${text(r["batchReference"])} · difference ${money(Number(r["variance"]))}` }} />;
        }} />)}</State></Section>
      <p className="panel-note">Posted batches are in Reports. Upfund cannot say here which posted payments are already in a batch.</p>
    </div>
  );
}

// ---------------------------------------------------------------- Loan products
export function OriginalProducts({ me, open, plain }: ScreenProps & { plain?: boolean }) {
  // Only an administrator may use the original's product settings; everyone else gets the same terms from their own overview.
  const admin = roleIs(me, "admin"), full = useOriginal(["products"], (a) => a.products(), admin), portal = useOriginal(["portal"], (a) => a.portal(), !admin);
  const q = admin ? full : { ...portal, data: portal.data?.products };
  const list = <State query={q}>{(d) => <NativeTable label="Loan products" rows={d} columns={[["name", "Product"], ["annualRatePercent", "Yearly rate"], ["installments", "Instalments"], ["repaymentCycle", "Paid"], ["gracePeriodDays", "Grace days"], ["active", "Offered"]]} open={(r) => <Action small action="saveProductTerms" me={me} open={open} initial={{ ...Object.fromEntries(["annualRatePercent", "installments", "repaymentCycle", "gracePeriodDays"].map((k) => [k, text(r[k])])), productId: text(r["id"]), about: text(r["name"]) }} />} />}</State>;
  if (plain) return <Section title="Loan products">{list}</Section>;
  return <div className="content-stack"><PageIntro title="Loan products" /><section className="panel list-card">{list}</section><p className="panel-note">Upfund holds no amount limits or fees for a product, and has no repayment calculator. Instalments appear on the loan after approval.</p></div>;
}

// ---------------------------------------------------------------- Notifications
export function OriginalNotifications() {
  const { search, set } = useOriginalSearch(), unread = search.queue === "unread", client = useQueryClient();
  const q = useOriginal(["notifications", unread], (a) => a.notifications(unread));
  const read = useMutation({ mutationFn: async (id: string | null) => { const api = await originalApi(); return id ? api.markNotificationRead(id) : api.markAllNotificationsRead(); }, onSuccess: () => client.invalidateQueries({ queryKey: ["original", "notifications"] }) });
  return (
    <div className="content-stack"><PageIntro title="Notifications" action={q.data?.unreadCount ? <button type="button" className="button button-outline" disabled={read.isPending} onClick={() => read.mutate(null)}>Mark all read</button> : undefined} />
      {read.error && <p role="alert" className="error-banner">{toApiError(read.error).message}</p>}
      <section className="panel list-card">
        <Tabs label="Show" value={unread ? "unread" : ""} onChange={(id) => set({ queue: id || undefined })} tabs={[{ id: "", label: "All" }, { id: "unread", label: "Unread", count: q.data?.unreadCount }]} />
        <State query={q} shape="list">{(d) => d.items.length ? <ul className="simple-list">{d.items.map((n) => {
          const to = fromOriginalAddress(n.href);
          return <li key={n.id}><div className="row"><span className={`dot ${n.readAt ? "" : "dot-info"}`} /><span className="wrap"><strong className="wrap">{n.title}</strong><small>{n.body} · {relativeTime(n.createdAt)}</small></span><span className="row-actions">{to && <Link className="button button-small button-outline" to="/upfund" search={to} onClick={() => { if (!n.readAt) read.mutate(n.id); }}>Open</Link>}{!n.readAt && <button type="button" className="button button-small button-ghost" disabled={read.isPending} onClick={() => read.mutate(n.id)}>Mark read</button>}</span></div></li>;
        })}</ul> : <EmptyState title={unread ? "You are up to date" : "No notifications"} detail="Upfund tells you here when something needs you." />}</State>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- Settings
export function OriginalSettings({ me, open, account }: ScreenProps & { account: { name: string; email: string | null } }) {
  const par = useOriginal(["par-config"], (a) => a.parThresholds(), !roleIs(me, "client", "marketing")), branches = useOriginal(["branches"], (a) => a.branches());
  return (
    <div className="content-stack"><PageIntro title="Settings" />
      <Section title="Your account" pad><dl className="detail-list"><div><dt>Name</dt><dd>{account.name}</dd></div>{account.email && <div><dt>Email</dt><dd>{account.email}</dd></div>}<div><dt>Role</dt><dd>{me.roles.filter((r) => r !== "staff").join(", ")}</dd></div></dl></Section>
      {!roleIs(me, "client", "marketing") && <Section title="PAR windows" pad action={par.data && <Action small action="saveParThresholds" me={me} open={open} initial={{ par30Days: String(par.data.par30Days), par60Days: String(par.data.par60Days), par90Days: String(par.data.par90Days) }} />}><State query={par} shape="list" rows={2}>{(d) => <dl className="detail-list"><div><dt>Days late</dt><dd>{d.par30Days}, {d.par60Days} and {d.par90Days}</dd></div><div><dt>Changed</dt><dd>{cell({ createdAt: d.updatedAt }, "createdAt")}</dd></div></dl>}</State></Section>}
      <Section title="Branches"><State query={branches} shape="list" rows={2}>{(d) => <NativeTable label="Branches" rows={d} columns={[["name", "Branch"], ["code", "Code"]]} />}</State></Section>
      <p className="panel-note">Staff, roles, branches and allocation policies are set up in Upfund itself. It offers no screen for them, here or in the original app.</p>
    </div>
  );
}
