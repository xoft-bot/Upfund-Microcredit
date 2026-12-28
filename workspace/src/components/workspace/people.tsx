import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Loader2, Pencil, Play, Plus, RefreshCw, Send } from "lucide-react";
import { jobRoles, roleLabel } from "@/lib/permissions";
import { capture, clearSynced, discard, queued, send, sendAll, subscribeQueue, type QueuedPayment } from "@/lib/offline-queue";
import { actions, branchesQuery, directoryQuery, has, jobsQuery, messagesQuery, newRequestKey, pageQuery, teamQuery, type Branch, type Client, type Method, type TeamMember } from "@/lib/workspace";
import { compactMoney, dateLabel, EmptyState, Guard, Loadable, Modal, money, NoAccess, Notice, PageIntro, StatRow, StatusPill, Switch, TableWrap, timeLabel, useCollect, useNotice, useOnlyMine, usePaged, useRoles, useRun, useTab, type NoticeApi } from "./ui";
import { AmountInput, Field } from "./inputs";
import { ClientPicker, Picker, SearchField, useListState, usePage } from "./lists";
import { ScorecardPanel } from "./management";
import { MethodPicker, NoMatch } from "./workspace";

// ---------------------------------------------------------------- Settings: people, branches and scheduled tasks
export function StaffAdminPanel({ api }: { api: NoticeApi }) {
  const team = useQuery(teamQuery), branches = useQuery({ ...branchesQuery, enabled: has("branches") });
  const { me } = useRoles();
  const [adding, setAdding] = useState(false), [q, setQ] = useState("");
  const staff = (team.data ?? []).filter((m) => `${m.name} ${m.email}`.toLowerCase().includes(q.toLowerCase())), { shown, more } = usePaged(staff, 12);
  const update = useRun(actions.updateStaff, api);
  if (!has("staffAdmin")) return null;
  return (
    <section className="panel" data-testid="staff-admin">
      <div className="panel-heading"><div><span className="eyebrow">Team</span><h3>Branches and sign-in</h3></div><button className="button button-outline" onClick={() => setAdding(true)} data-testid="button-add-staff"><Plus size={15} /> Add person</button></div>
      {(team.data?.length ?? 0) > 12 && <div className="toolbar"><SearchField label="Search people" placeholder="Search by name or email" value={q} onSearch={setQ} testId="input-search-staff" /><span className="result-count">{staff.length} people</span></div>}
      <TableWrap><table className="data-table data-table-compact">
        <thead><tr><th>Person</th><th>Branch</th><th className="text-right">Can sign in</th></tr></thead>
        <tbody>{shown.map((m) => (
          <tr key={m.id} data-testid={`staff-${m.email}`}>
            <td><strong>{m.name}</strong> <span className="mono-sub">{m.roles.length ? roleLabel(m.roles) : "Waiting for approval"}</span></td>
            <td><select aria-label={`Branch for ${m.name}`} className="table-select" value={m.branchId ?? ""} disabled={m.id === me?.userId || update.pending} onChange={(e) => update.run({ id: m.id, branchId: e.target.value || null, active: m.active }, `${m.name}'s branch was changed.`)}><option value="">All branches</option>{(branches.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></td>
            <td className="text-right"><Switch on={m.active} label={`${m.name} can sign in`} disabled={m.id === me?.userId || update.pending} onChange={(active) => update.run({ id: m.id, branchId: m.branchId, active }, active ? `${m.name} can sign in again.` : `${m.name} can no longer sign in.`)} testId={`switch-active-${m.email}`} /></td>
          </tr>
        ))}</tbody>
      </table></TableWrap>{more}
      <p className="panel-note">Original Upfund has no way to manage staff from a screen yet. This shows how it would work.</p>
      {adding && <AddStaffModal branches={branches.data ?? []} onClose={() => setAdding(false)} pageNotice={api} />}
    </section>
  );
}
function AddStaffModal({ branches, onClose, pageNotice }: { branches: Branch[]; onClose: () => void; pageNotice: NoticeApi }) {
  const api = useNotice(), add = useRun(actions.addStaff, api);
  const [f, setF] = useState({ name: "", email: "", roles: [] as string[], branchId: branches[0]?.id ?? "" });
  return (
    <Modal title="Add a person" eyebrow="Team" onClose={onClose} api={api}>
      <form className="modal-form" onSubmit={(e) => { e.preventDefault(); add.run({ name: f.name, email: f.email, roles: f.roles, branchId: f.branchId || null }, "", () => { pageNotice.ok(`${f.name} was added.`); onClose(); }); }}>
        <Field label="Full name"><input required minLength={2} value={f.name} onChange={(e) => setF((v) => ({ ...v, name: e.target.value }))} data-testid="input-staff-name" /></Field>
        <Field label="Email"><input required type="email" value={f.email} onChange={(e) => setF((v) => ({ ...v, email: e.target.value }))} data-testid="input-staff-email" /></Field>
        <Field label="Branch"><select value={f.branchId} onChange={(e) => setF((v) => ({ ...v, branchId: e.target.value }))}><option value="">All branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
        <fieldset><legend>Roles</legend><div className="role-checks role-checks-start">{jobRoles.map((r) => <label key={r.value} className="check-row"><input type="checkbox" checked={f.roles.includes(r.value)} onChange={(e) => setF((v) => ({ ...v, roles: e.target.checked ? [...v.roles, r.value] : v.roles.filter((x) => x !== r.value) }))} data-testid={`new-role-${r.value}`} /> {r.label}</label>)}</div></fieldset>
        <p className="field-hint">No invitation is sent from trial data.</p>
        <div className="modal-actions"><button type="button" className="button button-ghost" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={add.pending || !f.roles.length} data-testid="button-save-staff">{add.pending && <Loader2 className="spin" size={15} />} Add person</button></div>
      </form>
    </Modal>
  );
}
export function BranchesPanel({ api }: { api: NoticeApi }) {
  const { can } = useRoles();
  const branches = useQuery(branchesQuery);
  const [editing, setEditing] = useState<Omit<Branch, "clients" | "balance" | "id"> & { id: string | null } | null>(null);
  const inner = useNotice(), save = useRun(actions.saveBranch, inner);
  return (
    <section className="panel" data-testid="branches-panel">
      <div className="panel-heading"><div><span className="eyebrow">Company</span><h3>Branches</h3></div>{can("administer") && <button className="button button-outline" onClick={() => { inner.clear(); setEditing({ id: null, name: "", code: "", location: "", active: true }); }} data-testid="button-new-branch"><Plus size={15} /> New branch</button>}</div>
      <Loadable query={branches} empty={<EmptyState title="No branches yet" detail="Add the first branch." />}>{(list) => (
        <TableWrap><table className="data-table data-table-compact"><thead><tr><th>Branch</th><th>Location</th><th className="text-right">Clients</th><th className="text-right">Principal owed</th><th>Status</th><th /></tr></thead>
          <tbody>{list.map((b) => <tr key={b.id}><td><strong>{b.name}</strong> <span className="mono-sub">{b.code}</span></td><td>{b.location}</td><td className="font-data text-right">{b.clients}</td><td className="font-data text-right">{money(b.balance)}</td><td>{b.active ? "Open" : "Closed"}</td><td className="text-right">{can("administer") && <button className="button button-small button-ghost" onClick={() => { inner.clear(); setEditing(b); }} aria-label={`Edit ${b.name}`}><Pencil size={14} /> Edit</button>}</td></tr>)}</tbody></table></TableWrap>
      )}</Loadable>
      {editing && <Modal title={editing.id ? "Edit branch" : "New branch"} eyebrow="Branches" onClose={() => setEditing(null)} api={inner}>
        <form className="modal-form" onSubmit={(e) => { e.preventDefault(); save.run({ id: editing.id, name: editing.name, code: editing.code, location: editing.location, active: editing.active }, "", () => { api.ok(`${editing.name} saved.`); setEditing(null); }); }}>
          {(["name", "code", "location"] as const).map((k) => <label key={k}>{k === "name" ? "Name" : k === "code" ? "Short code" : "Location"}<input required minLength={2} value={editing[k]} onChange={(e) => setEditing((v) => v && { ...v, [k]: e.target.value })} data-testid={`input-branch-${k}`} /></label>)}
          <label className="check-row"><input type="checkbox" checked={editing.active} onChange={(e) => setEditing((v) => v && { ...v, active: e.target.checked })} /> Open for business</label>
          <div className="modal-actions"><button type="button" className="button button-ghost" onClick={() => setEditing(null)}>Cancel</button><button className="button button-primary" disabled={save.pending} data-testid="button-save-branch">Save branch</button></div>
        </form></Modal>}
    </section>
  );
}
export function JobsPanel({ api }: { api: NoticeApi }) {
  const jobs = useQuery(jobsQuery), run = useRun(actions.runJob, api);
  return (
    <section className="panel" data-testid="jobs-panel">
      <div className="panel-heading"><div><span className="eyebrow">Company</span><h3>Scheduled tasks</h3></div></div>
      <Loadable query={jobs} empty={<EmptyState title="No tasks" detail="Nothing is scheduled." />}>{(list) => <ul className="simple-list">{list.map((j) => <li key={j.id}><div className="row"><span className="dot fill-info" /><div><strong>{j.name}</strong><small>{j.schedule}{j.lastRunAt ? ` · last run ${timeLabel(j.lastRunAt)}: ${j.lastResult}` : " · not run yet"}</small></div><button className="button button-small button-outline" disabled={run.pending} onClick={() => run.run(j.id, (r) => `${j.name}: ${r.result}.`)} data-testid={`button-run-${j.id}`}><Play size={13} /> Run now</button></div></li>)}</ul>}</Loadable>
      <p className="panel-note">In trial data these run only when you press the button.</p>
    </section>
  );
}

// ---------------------------------------------------------------- Team
const teamTabs = [{ id: "performance", label: "Performance" }, { id: "assignments", label: "Assignments" }] as const;
export function TeamPage() {
  const { can } = useRoles();
  const { tab, bar } = useTab(has("assignments") ? teamTabs : teamTabs.slice(0, 1));
  if (!can("viewTeam")) return <div className="content-stack"><PageIntro title="Team" /><section className="panel"><NoAccess what="Staff reporting" /></section></div>;
  return <div className="content-stack"><PageIntro title="Team" />{has("assignments") && bar}{tab === "performance" ? <ScorecardPanel /> : <Assignments />}</div>;
}
function Assignments() {
  const { can } = useRoles();
  const api = useNotice();
  const { search, set } = useListState();
  const list = usePage("clients", { q: search.q }), team = useQuery(teamQuery), directory = useQuery(directoryQuery);
  // Clients stay chosen while you search or turn the page.
  const [picked, setPicked] = useState<Map<string, Client>>(new Map()), [officer, setOfficer] = useState(""), [collector, setCollector] = useState("");
  const run = useRun(async () => {
    const groups = new Map<string, { clientIds: string[]; officerId: string | null; collectorId: string | null }>();
    for (const c of picked.values()) {
      const officerId = officer === "" ? c.officerId : officer === "none" ? null : officer, collectorId = collector === "" ? c.collectorId : collector === "none" ? null : collector, k = `${officerId}|${collectorId}`;
      const g = groups.get(k) ?? { clientIds: [], officerId, collectorId }; g.clientIds.push(c.id); groups.set(k, g);
    }
    for (const g of groups.values()) await actions.assignClients(g);
  }, api);
  const who = (id: string | null) => (id ? directory.data?.[id] ?? "Staff" : "Nobody"), of = (role: string, nobody: string) => [{ id: "none", label: nobody }, ...(team.data ?? []).filter((t: TeamMember) => t.active && t.roles.includes(role)).map((t) => ({ id: t.id, label: t.name, sub: t.email }))];
  const n = list.counts, none = n?.["noCollector"] ?? 0;
  return (
    <>
      <Notice api={api} />
      <StatRow items={[{ label: "clients", value: n?.["all"] ?? "—", tone: "info" }, { label: "without a collector", value: n ? none : "—", tone: none ? "warning" : "success" }, { label: "chosen", value: picked.size }]} />
      <section className="panel" data-testid="assignments">
        <div className="toolbar toolbar-wrap"><SearchField label="Search clients" placeholder="Search by name, reference or phone" value={search.q ?? ""} onSearch={(q) => set({ q })} busy={list.searching} testId="input-search-assignments" />
        {can("assignStaff") && <form className="filter-selects" onSubmit={(e) => { e.preventDefault(); run.run(undefined, `${picked.size} ${picked.size === 1 ? "client" : "clients"} assigned.`, () => { setPicked(new Map()); setOfficer(""); setCollector(""); }); }}>
          <Picker hideLabel label="Loan officer" placeholder="Choose a loan officer" value={officer} onChange={setOfficer} options={of("officer", "No loan officer")} testId="select-officer" />
          <Picker hideLabel label="Collector" placeholder="Choose a collector" value={collector} onChange={setCollector} options={of("collector", "No collector")} testId="select-collector" />
          <button className="button button-primary" disabled={run.pending || !picked.size || (!officer && !collector)} data-testid="button-assign">{run.pending && <Loader2 className="spin" size={15} />} Assign {picked.size || ""}</button>
        </form>}</div>
        <Loadable query={list.rows} empty={search.q ? <NoMatch what="client" clear={() => set({ q: undefined })} /> : <EmptyState title="No clients yet" detail="Add clients first." />}>{(rows) => <><TableWrap><table className="data-table data-table-compact"><thead><tr><th>Client</th><th>Branch</th><th>Loan officer</th><th>Collector</th></tr></thead>
          <tbody>{rows.map((c) => <tr key={c.id}><td><label className="check-row"><input type="checkbox" checked={picked.has(c.id)} onChange={(e) => setPicked((p) => { const next = new Map(p); if (e.target.checked) next.set(c.id, c); else next.delete(c.id); return next; })} data-testid={`pick-${c.externalRef}`} /> <strong>{c.displayName}</strong> <span className="mono-sub">{c.externalRef}</span></label></td><td>{c.branchName}</td><td>{who(c.officerId)}</td><td data-testid={`collector-${c.externalRef}`}>{who(c.collectorId)}</td></tr>)}</tbody></table></TableWrap>{list.pager}</>}</Loadable>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- Messages
const templates = [
  { id: "due", label: "Payment due", body: "Hello {name}, your payment of {amount} is due on {date}. You can pay at the branch or by mobile money. Upfund" },
  { id: "late", label: "Payment overdue", body: "Hello {name}, {amount} was due on {date} and has not been received. Please pay or call your branch today. Upfund" },
  { id: "own", label: "Write my own", body: "" },
];
export const MessagesPage = () => <Guard capability="messages" title="Messages" what="Sending messages to clients"><Messages /></Guard>;
function Messages() {
  const { can } = useRoles();
  const api = useNotice();
  const messages = useQuery(messagesQuery);
  const sendRun = useRun(actions.sendMessage, api);
  const [to, setTo] = useState("overdue"), [one, setOne] = useState({ id: "", label: "" }), [channel, setChannel] = useState<"sms" | "whatsapp">("sms"), [template, setTemplate] = useState("late"), [body, setBody] = useState(templates[1]?.body ?? ""), [key, setKey] = useState(newRequestKey);
  const week = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala" }).format(Date.now() + 7 * 86400_000);
  const audience = useQuery({ ...pageQuery("loans", { ...(to === "due" ? { status: "active", dueBy: week } : { status: "overdue" }), limit: 5000 }), enabled: to !== "one" });
  const people = useMemo(() => (to === "one" ? (one.id ? [one.id] : []) : [...new Set((audience.data?.rows ?? []).map((l) => l.clientId))]), [audience.data, to, one.id]);
  const failed = (messages.data ?? []).filter((m) => m.status === "failed").length;
  const { shown, more } = usePaged(messages.data ?? []);
  return (
    <div className="content-stack">
      <PageIntro title="Messages" />
      <Notice api={api} />
      <StatRow items={[{ label: "sent", value: (messages.data ?? []).length - failed, tone: "success" }, { label: "not delivered", value: failed, tone: failed ? "danger" : "info" }]} />
      {can("sendMessage") && <section className="panel panel-pad"><h3 className="panel-title">New message</h3>
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); sendRun.run({ clientIds: people, channel, body, requestKey: key }, (r) => `${r.sent} sent${r.failed ? `, ${r.failed} not delivered` : ""}. Trial messages never leave this workspace.`, () => setKey(newRequestKey())); }}>
          <div className="form-grid">
            <Field label="To"><select value={to} onChange={(e) => setTo(e.target.value)} data-testid="select-message-to"><option value="overdue">Everyone overdue</option><option value="due">Everyone due this week</option><option value="one">One client</option></select></Field>
            {to === "one" && <ClientPicker label="Client" required placeholder="Search by name, reference or phone" value={one.id} chosen={one.label} onChange={(id, o) => setOne({ id, label: o?.label ?? "" })} testId="select-message-client" />}
            <Field label="By"><select value={channel} onChange={(e) => setChannel(e.target.value as "sms" | "whatsapp")}><option value="sms">SMS</option><option value="whatsapp">WhatsApp</option></select></Field>
            <Field label="Wording"><select value={template} onChange={(e) => { setTemplate(e.target.value); setBody(templates.find((t) => t.id === e.target.value)?.body ?? ""); }}>{templates.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></Field>
          </div>
          <Field label="Message"><textarea rows={3} maxLength={320} required minLength={5} value={body} onChange={(e) => setBody(e.target.value)} data-testid="input-message" /></Field>
          <p className="field-hint">{"{name}, {amount} and {date} are filled in for each client."} {body.length} of 320 characters.</p>
          <button className="button button-primary button-start" disabled={sendRun.pending || !people.length || body.trim().length < 5} data-testid="button-send-message">{sendRun.pending ? <Loader2 className="spin" size={15} /> : <Send size={15} />} Send to {people.length} {people.length === 1 ? "client" : "clients"}</button>
        </form></section>}
      <section className="panel"><Loadable query={messages} empty={<EmptyState title="No messages yet" detail="Messages you send appear here." />}>{() => <><ul className="simple-list" data-testid="message-list">{shown.map((m) => <li key={m.id}><div className="row"><span className={`dot fill-${m.status === "sent" ? "success" : "danger"}`} /><div><strong>{m.clientName}</strong><small className="wrap">{m.body}</small></div><small>{m.error ?? "Sent"} · {timeLabel(m.at)}</small></div></li>)}</ul>{more}</>}</Loadable></section>
    </div>
  );
}

// ---------------------------------------------------------------- Field collections
interface FieldLoan { id: string; ref: string; clientName: string; nextDueOn: string | null; nextDueAmount: number | null; totalOutstanding: number; status: string }
const listKey = "upfund-field-list";
export const FieldPage = () => <Guard capability="offline" title="Field collections" what="Recording payments without a connection"><FieldWork /></Guard>;
const emptyQueue: QueuedPayment[] = [];
function FieldWork() {
  const { me, can } = useRoles();
  const api = useNotice(), queryClient = useQueryClient(), collect = useCollect();
  const own = useOnlyMine(), loans = useQuery(pageQuery("loans", { status: "open", sort: "due", limit: 1000, ...(own ? { assignedTo: own } : {}) }));
  const items = useSyncExternalStore(subscribeQueue, queued, () => emptyQueue).filter((i) => i.by === me?.userId);
  const [saved, setSaved] = useState<FieldLoan[]>([]), [loanId, setLoanId] = useState(""), [amount, setAmount] = useState(""), [method, setMethod] = useState<Method>("cash"), [busy, setBusy] = useState(false);
  const mine = loans.data?.rows.filter(collect);
  // The day's list stays on the device, so a payment can still be captured when the connection drops.
  useEffect(() => { try { setSaved(JSON.parse(sessionStorage.getItem(`${listKey}-${me?.userId}`) ?? "[]") as FieldLoan[]); } catch { /* no saved list */ } }, [me?.userId]);
  useEffect(() => { if (mine?.length && me) sessionStorage.setItem(`${listKey}-${me.userId}`, JSON.stringify(mine.map(({ id, ref, clientName, nextDueOn, nextDueAmount, totalOutstanding, status }) => ({ id, ref, clientName, nextDueOn, nextDueAmount, totalOutstanding, status })))); });
  const list: FieldLoan[] = [...(mine ?? saved)].sort((a, b) => (a.nextDueOn ?? "").localeCompare(b.nextDueOn ?? ""));
  const loan = list.find((l) => l.id === loanId), value = Number(amount), waiting = items.filter((i) => i.state === "saved_on_device"), held = items.filter((i) => i.loanId === loanId && i.state !== "synced" && i.state !== "failed").reduce((s, i) => s + i.amount, 0);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["portfolio"] });
  async function sendWaiting() {
    if (!me) return;
    setBusy(true);
    const r = await sendAll(me.userId);
    setBusy(false); refresh();
    const text = [r.sent && `${r.sent} sent`, r.failed && `${r.failed} refused`, r.left && `${r.left} still on this device`].filter(Boolean).join(", ");
    if (r.failed || r.left) api.fail(`${text}.`); else api.ok(`${text}.`);
  }
  if (!can("recordPayment")) return <div className="content-stack"><PageIntro title="Field collections" /><section className="panel"><NoAccess what="Recording payments" /></section></div>;
  return (
    <div className="content-stack">
      <PageIntro title="Field collections" action={<button className="button button-primary" disabled={busy || !waiting.length} onClick={sendWaiting} data-testid="button-sync">{busy ? <Loader2 className="spin" size={15} /> : <RefreshCw size={15} />} Send {waiting.length || ""} waiting</button>} />
      <Notice api={api} />
      <StatRow items={[{ label: "to visit", value: list.length, tone: "info" }, { label: "on this device", value: waiting.length, sub: compactMoney(waiting.reduce((s, i) => s + i.amount, 0)), tone: waiting.length ? "warning" : "success" }, { label: "refused", value: items.filter((i) => i.state === "failed").length, tone: items.some((i) => i.state === "failed") ? "danger" : "success" }]} />
      <section className="panel panel-pad"><h3 className="panel-title">Take a payment</h3>
        <form className="inline-form" onSubmit={(e) => { e.preventDefault(); if (!loan || !me) return; capture({ key: newRequestKey(), by: me.userId, loanId: loan.id, loanRef: loan.ref, clientName: loan.clientName, amount: value, method, at: new Date().toISOString() }); api.ok(`${money(value)} from ${loan.clientName} is saved on this device. It is not a receipt until it has been sent.`); setAmount(""); setLoanId(""); }}>
          <Picker label="Client" required placeholder="Search by client name or loan reference" value={loanId} onChange={setLoanId} options={list.map((l) => ({ id: l.id, label: `${l.clientName} · ${l.ref}`, sub: `Due ${dateLabel(l.nextDueOn)} · ${money(l.totalOutstanding)} owed` }))} testId="select-field-loan" />
          {loan && <div className="summary-line"><span>Due {dateLabel(loan.nextDueOn)}: {money(loan.nextDueAmount)}</span><b>{money(loan.totalOutstanding)}</b></div>}
          <Field label="Amount received (UGX)"><AmountInput  value={amount} onChange={setAmount} required data-testid="input-field-amount" /></Field>
          {loan && value > loan.totalOutstanding - held && <p className="field-error" role="alert">This is more than the {money(Math.max(0, loan.totalOutstanding - held))} left to collect.</p>}
          <MethodPicker method={method} onChange={setMethod} />
          <button className="button button-primary button-start" disabled={!loan || !Number.isInteger(value) || value <= 0 || value > loan.totalOutstanding - held} data-testid="button-capture">Save on this device</button>
        </form></section>
      <section className="panel" data-testid="field-queue">
        <div className="panel-title-pad"><h3 className="panel-title">Captured payments</h3>{items.some((i) => i.state === "synced") && <button className="text-link" onClick={clearSynced}>Clear sent</button>}</div>
        {items.length ? <ul className="simple-list">{items.map((i) => <li key={i.key}><div className="row row-wrap"><span className={`dot fill-${i.state === "synced" ? "success" : i.state === "failed" ? "danger" : "warning"}`} /><div><strong>{i.clientName} · {money(i.amount)}</strong><small className="wrap">{timeLabel(i.at)}{i.receipt ? ` · receipt ${i.receipt}` : ""}{i.problem ? ` · ${i.problem}` : ""}</small></div><span className="row-actions"><StatusPill value={i.state} />{i.state === "failed" && <><button className="button button-small button-outline" onClick={async () => { const s = await send(i.key); refresh(); if (s === "synced") api.ok("Payment sent."); else api.fail(queued().find((q) => q.key === i.key)?.problem ?? "Not sent."); }}>Try again</button><button className="button button-small button-ghost" onClick={() => discard(i.key)} data-testid="button-discard">Remove</button></>}</span></div></li>)}</ul> : <EmptyState title="Nothing captured" detail="Payments you take appear here until they are sent." />}
      </section>
      <Link to="/payments" className="text-link">See all recorded payments</Link>
    </div>
  );
}
