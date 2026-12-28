import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { actions, activityQuery, calendarQuery, has, newRequestKey, notificationsQuery, pageQuery, reconciliationsQuery, type Instalment, type Method, type Reconciliation } from "@/lib/workspace";
import { dateLabel, EmptyState, kampalaToday, Loadable, money, Notice, PageIntro, ReasonModal, relativeTime, StatRow, TableWrap, StatusPill, useNotice, usePaged, useRoles, useRule, useRun, useTab } from "./ui";
import { AmountInput, Field } from "./inputs";
import { BankPanel } from "./finance";

const methodLabel = (m: Method) => (m === "cash" ? "Cash" : "Mobile money");
const dayOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala" }).format(new Date(iso));

// ---------------------------------------------------------------- Reconciliation
const reconciliationTabs = [{ id: "counts", label: "Daily counts" }, { id: "bank", label: "Bank and mobile money" }] as const;
export function ReconciliationPage() {
  const { can, me } = useRoles();
  const api = useNotice();
  const payments = useQuery(pageQuery("payments", { uncounted: true, limit: 5000 }));
  const recs = useQuery(reconciliationsQuery);
  const submit = useRun(actions.submitReconciliation, api);
  const decide = useRun(actions.decideReconciliation, api);
  const fees = useRun(actions.applyLateFees, api);
  const [form, setForm] = useState({ date: kampalaToday(), method: "cash" as Method, counted: "", note: "", key: newRequestKey() });
  const [deciding, setDeciding] = useState<{ rec: Reconciliation; approve: boolean } | null>(null);
  const needsOther = useRule("distinct_reconciliation_decider");
  const { tab, bar } = useTab(has("bank") && can("manageBank") ? reconciliationTabs : reconciliationTabs.slice(0, 1));
  const waiting = useMemo(() => {
    const groups = new Map<string, { date: string; method: Method; total: number; count: number }>();
    for (const p of payments.data?.rows ?? []) {
      if (p.method === "credit") continue;
      const date = dayOf(p.recordedAt);
      const k = `${date}|${p.method}`;
      const g = groups.get(k) ?? { date, method: p.method, total: 0, count: 0 };
      g.total += p.amount; g.count += 1;
      groups.set(k, g);
    }
    return [...groups.values()].sort((a, b) => b.date.localeCompare(a.date));
  }, [payments.data]);
  const expected = waiting.find((w) => w.date === form.date && w.method === form.method);
  const difference = form.counted === "" || !expected ? 0 : Number(form.counted) - expected.total;
  if (tab === "bank") return <div className="content-stack"><PageIntro title="Reconciliation" />{bar}<BankPanel /></div>;
  return (
    <div className="content-stack">
      <PageIntro title="Reconciliation" action={can("applyLateFees") ? <button className="button button-outline" disabled={fees.pending} onClick={() => fees.run(undefined, "Late fees checked for all overdue instalments.")} data-testid="button-late-fees">Charge late fees</button> : undefined} />
      {has("bank") && can("manageBank") && bar}
      <Notice api={api} />
      <StatRow items={[
        { label: "payments not yet counted", value: waiting.reduce((s, w) => s + w.count, 0), tone: "warning" },
        { label: "waiting for approval", value: (recs.data ?? []).filter((r) => r.status === "matched" || r.status === "variance").length, tone: "info" },
        { label: "with a difference", value: (recs.data ?? []).filter((r) => r.status === "variance").length, tone: "danger" },
      ]} />
      {can("submitReconciliation") && (
        <section className="panel panel-pad">
          <h3 className="panel-title">Count the day's takings</h3>
          <form className="inline-form inline-form-wide" onSubmit={(e) => { e.preventDefault(); submit.run({ date: form.date, method: form.method, counted: Number(form.counted), note: form.note, requestKey: form.key }, "Count submitted for approval.", () => setForm((f) => ({ ...f, counted: "", note: "", key: newRequestKey() }))); }}>
            <Field label="Day"><input type="date" max={kampalaToday()} value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} required data-testid="input-recon-date" /></Field>
            <Field label="Method"><select value={form.method} onChange={(e) => setForm((f) => ({ ...f, method: e.target.value as Method }))} data-testid="select-recon-method"><option value="cash">Cash</option><option value="mobile_money">Mobile money</option></select></Field>
            <Field label="Amount counted (UGX)"><AmountInput  value={form.counted} onChange={(v0) => setForm((f) => ({ ...f, counted: v0 }))} required data-testid="input-recon-counted" /></Field>
            <Field label={`Note${difference !== 0 ? " (needed: there is a difference)" : ""}`}><input value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} required={difference !== 0} data-testid="input-recon-note" /></Field>
            <button className="button button-primary" disabled={submit.pending || !expected || form.counted === ""} data-testid="button-submit-recon">{submit.pending && <Loader2 className="spin" size={15} />} Submit count</button>
          </form>
          {waiting.length > 0 && <div className="row-actions row-actions-start" data-testid="recon-days">{waiting.slice(0, 6).map((w) => <button key={`${w.date}-${w.method}`} type="button" className="button button-small button-outline" onClick={() => setForm((f) => ({ ...f, date: w.date, method: w.method }))}>{dateLabel(w.date)} · {methodLabel(w.method)}</button>)}</div>}
          <p className={difference !== 0 ? "field-error" : "field-hint"} data-testid="recon-expected">
            {expected ? `Recorded for this day: ${money(expected.total)} in ${expected.count} ${expected.count === 1 ? "payment" : "payments"}.${form.counted !== "" ? ` Difference: ${money(difference)}.` : ""}` : `No ${methodLabel(form.method).toLowerCase()} payments are waiting to be counted for this day.`}
          </p>
        </section>
      )}
      <section className="panel">
        <Loadable query={recs} empty={<EmptyState title="No counts yet" detail="Submitted counts appear here for approval." />}>
          {(list) => (
            <TableWrap><table className="data-table">
              <thead><tr><th>Count</th><th>Day</th><th className="text-right">Recorded</th><th className="text-right">Counted</th><th className="text-right">Difference</th><th>Status</th><th className="text-right">Action</th></tr></thead>
              <tbody>{list.map((r) => (
                <tr key={r.id} className={r.status === "variance" ? "row-overdue" : ""} data-testid={`row-recon-${r.ref}`}>
                  <td><strong>{r.ref}</strong><span className="mono-sub"> {methodLabel(r.method)} · {r.paymentCount} payments</span></td>
                  <td>{dateLabel(r.businessDate)}</td>
                  <td className="font-data text-right">{money(r.expected)}</td>
                  <td className="font-data text-right">{money(r.counted)}</td>
                  <td className="font-data text-right">{money(r.variance)}</td>
                  <td><StatusPill value={r.status} /></td>
                  <td className="text-right">{(r.status === "matched" || r.status === "variance") && can("decideReconciliation") ? (needsOther && r.submittedBy === me?.userId ? <span className="muted-action">Needs another person</span> : (
                    <span className="row-actions">
                      <button className="button button-small button-primary" disabled={decide.pending} onClick={() => r.status === "matched" ? decide.run({ id: r.id, approve: true, note: "" }, `${r.ref} approved.`) : setDeciding({ rec: r, approve: true })} data-testid={`button-approve-${r.ref}`}><Check size={14} /> Approve</button>
                      <button className="button button-small button-ghost" onClick={() => setDeciding({ rec: r, approve: false })} data-testid={`button-reject-${r.ref}`}>Reject</button>
                    </span>
                  )) : <span className="muted-action">{r.decisionNote ?? r.note ?? "—"}</span>}</td>
                </tr>
              ))}</tbody>
            </table></TableWrap>
          )}
        </Loadable>
      </section>
      {deciding && <ReasonModal title={deciding.approve ? "Approve with a difference" : "Reject count"} eyebrow={deciding.rec.ref} label="Note" confirm={deciding.approve ? "Approve" : "Reject"} pending={decide.pending} api={api} onClose={() => setDeciding(null)}
        onSubmit={(note) => decide.run({ id: deciding.rec.id, approve: deciding.approve, note }, `${deciding.rec.ref} ${deciding.approve ? "approved" : "rejected; its payments can be counted again"}.`, () => setDeciding(null))} />}
    </div>
  );
}

// ---------------------------------------------------------------- Notifications
const knownLinks = ["/overview", "/kyc", "/clients", "/applications", "/approvals", "/disbursements", "/collections", "/reconciliation", "/corrections"] as const;
const notificationTabs = [{ id: "for-you", label: "For you" }, { id: "activity", label: "Activity" }] as const;
export function NotificationsPage() {
  const api = useNotice();
  const items = useQuery(notificationsQuery);
  const mark = useRun(actions.markNotificationsRead, api);
  const activity = useQuery(activityQuery);
  const { tab, bar } = useTab(notificationTabs);
  const unread = (items.data ?? []).filter((i) => !i.read).length;
  return (
    <div className="content-stack">
      <PageIntro title="Notifications" action={unread ? <button className="button button-outline" disabled={mark.pending} onClick={() => mark.run(undefined, "All marked as read.")} data-testid="button-mark-read"><Check size={15} /> Mark all read</button> : undefined} />
      <Notice api={api} />
      {bar}
      {tab === "activity" && <section className="panel list-card" data-testid="activity-list"><Loadable query={activity} empty={<EmptyState title="No activity yet" detail="Changes made by the team appear here." />}>{(list) => <ul className="simple-list">{list.map((a) => <li key={a.id}><div className="row"><span className="dot fill-info" /><div><strong>{a.title}</strong><small>{a.detail}</small></div><small>{relativeTime(a.timestamp)}</small></div></li>)}</ul>}</Loadable></section>}
      {tab === "for-you" && <section className="panel list-card">
        <Loadable query={items} empty={<EmptyState title="No notifications" detail="You will see items here when something needs your role." />}>
          {(list) => (
            <ul className="simple-list">{list.map((i) => {
              const to = knownLinks.find((l) => l === i.link) ?? "/overview";
              return <li key={i.id} data-testid="notification-item"><Link to={to}><span className={`dot ${i.read ? "fill-muted" : "fill-info"}`} /><div><strong>{i.title}</strong><small>{i.body}</small></div><small>{relativeTime(i.createdAt)}</small></Link></li>;
            })}</ul>
          )}
        </Loadable>
      </section>}
    </div>
  );
}

// ---------------------------------------------------------------- Calendar
const calendarTabs = [{ id: "list", label: "List" }, { id: "month", label: "Month" }] as const;
export function CalendarPage() {
  const { tab, bar } = useTab(calendarTabs);
  const items = useQuery(calendarQuery);
  const today = kampalaToday();
  const groups = useMemo(() => {
    const map = new Map<string, NonNullable<typeof items.data>>();
    for (const i of items.data ?? []) {
      const k = i.state === "overdue" ? "Overdue" : i.dueOn;
      const day = map.get(k); if (day) day.push(i); else map.set(k, [i]);
    }
    return [...map.entries()].sort(([a], [b]) => (a === "Overdue" ? -1 : b === "Overdue" ? 1 : a.localeCompare(b)));
  }, [items.data]);
  const { shown, more } = usePaged(groups, 14);
  const all = items.data ?? [];
  const week = new Date(`${today}T12:00:00+03:00`); week.setDate(week.getDate() + 7);
  const weekEnd = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala" }).format(week);
  return (
    <div className="content-stack">
      <PageIntro title="Calendar" />
      <StatRow items={[
        { label: "overdue instalments", value: all.filter((i) => i.state === "overdue").length, tone: "danger" },
        { label: "due today", value: all.filter((i) => i.dueOn === today).length, tone: "warning" },
        { label: "due in 7 days", value: all.filter((i) => i.state !== "overdue" && i.dueOn >= today && i.dueOn <= weekEnd).length, tone: "info" },
      ]} />
      {bar}
      <Loadable query={items} empty={<section className="panel"><EmptyState title="Nothing due" detail="Instalments appear here once loans are paid out." /></section>}>
        {() => tab === "month" ? <MonthView items={all} today={today} /> : <>{shown.map(([day, rows]) => <DueDay key={day} day={day} rows={rows} today={today} />)}{more}</>}
      </Loadable>
    </div>
  );
}

/** One day of the list. A busy day opens a few rows at a time; its total always covers the whole day. */
function DueDay({ day, rows, today }: { day: string; rows: Instalment[]; today: string }) {
  const { shown, more } = usePaged(rows, 10);
  return (
    <section className="panel list-card" data-testid={`calendar-${day}`}>
      <h3 className="panel-title panel-title-pad">{day === "Overdue" ? "Overdue" : day === today ? `Today · ${dateLabel(day)}` : dateLabel(day)} <small>{money(rows.reduce((s, r) => s + r.amountDue - r.amountPaid, 0))}</small></h3>
      <ul className="simple-list">{shown.map((r) => (
        <li key={r.id}><Link {...(has("clientRecord") ? { to: "/loans/$loanId" as const, params: { loanId: r.loanId } } : { to: "/collections" as const })}><span className={`dot fill-${r.state === "overdue" ? "danger" : r.state === "late" ? "warning" : "info"}`} /><div><strong>{r.clientName}</strong><small>{r.loanRef} · instalment {r.seq}{day === "Overdue" ? ` · was due ${dateLabel(r.dueOn)}` : r.state === "late" ? " · in grace period" : ""}</small></div><b>{money(r.amountDue - r.amountPaid)}</b></Link></li>
      ))}</ul>
      {more}
    </section>
  );
}

function MonthView({ items, today }: { items: Instalment[]; today: string }) {
  const [month, setMonth] = useState(today.slice(0, 7)), [day, setDay] = useState(today);
  const start = new Date(`${month}-01T00:00:00Z`), lead = (start.getUTCDay() + 6) % 7, count = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate();
  const byDay = new Map<string, Instalment[]>();
  for (const i of items) { const own = byDay.get(i.dueOn); if (own) own.push(i); else byDay.set(i.dueOn, [i]); }
  const shift = (n: number) => { const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + n, 1)).toISOString().slice(0, 7); setMonth(d); setDay(d === today.slice(0, 7) ? today : `${d}-01`); };
  const chosen = byDay.get(day) ?? [], page = usePaged(chosen, 10);
  return (
    <section className="panel" data-testid="calendar-month">
      <div className="panel-heading"><h3>{start.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</h3><span className="row-actions"><button className="icon-button" onClick={() => shift(-1)} aria-label="Previous month"><ChevronLeft size={17} /></button><button className="icon-button" onClick={() => shift(1)} aria-label="Next month"><ChevronRight size={17} /></button></span></div>
      <div className="month-grid">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d} className="month-head">{d}</span>)}{Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
        {Array.from({ length: count }, (_, i) => { const d = `${month}-${String(i + 1).padStart(2, "0")}`, rows = byDay.get(d) ?? [], late = rows.some((r) => r.state === "overdue"); return <button key={d} type="button" className={`month-day ${rows.length ? (late ? "month-late" : "month-due") : ""} ${d === today ? "month-today" : ""}`} aria-pressed={d === day} aria-label={`${dateLabel(d)}, ${rows.length} due`} onClick={() => setDay(d)}><b>{i + 1}</b>{rows.length > 0 && <small>{rows.length}</small>}</button>; })}</div>
      <h3 className="panel-title panel-title-pad">{dateLabel(day)} <small>{chosen.length ? money(chosen.reduce((s, r) => s + r.amountDue - r.amountPaid, 0)) : ""}</small></h3>
      {chosen.length ? <><ul className="simple-list">{page.shown.map((r) => <li key={r.id}><Link {...(has("clientRecord") ? { to: "/loans/$loanId" as const, params: { loanId: r.loanId } } : { to: "/collections" as const })}><span className={`dot fill-${r.state === "overdue" ? "danger" : "warning"}`} /><div><strong>{r.clientName}</strong><small>{r.loanRef} · instalment {r.seq}</small></div><b>{money(r.amountDue - r.amountPaid)}</b></Link></li>)}</ul>{page.more}</> : <p className="list-empty">Nothing due</p>}
    </section>
  );
}
