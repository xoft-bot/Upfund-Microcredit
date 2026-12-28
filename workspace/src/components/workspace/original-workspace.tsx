// The real workspace. Its records, figures and permissions all come from original Upfund; nothing here can show a demo or Lovable Cloud record.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { ArrowDownToLine, Banknote, Bell, BookOpen, Calculator, ClipboardCheck, ClipboardList, FileBarChart, IdCard, LayoutDashboard, LogOut, Menu, Moon, ReceiptText, Route as RouteIcon, Scale, ScrollText, Search, Settings2, Sun, Users, WalletCards, X } from "lucide-react";
import { BrandLogo, BrandSymbol } from "@/components/brand/logo";
import { meQuery, originalApi, toApiError, type Me } from "@/lib/workspace";
import { hostConfig, isUpfund } from "@/lib/api/upfund/config";
import { createIdentity, firebaseProvider, type Identity } from "@/lib/api/upfund/identity";
import { SearchField } from "./lists";
import { OriginalForm, type OriginalAction } from "./original-forms";
import { roleIs, useOriginal, useOriginalSearch, type OpenForm, type Row } from "./original-parts";
import { OriginalApplication, OriginalClient, OriginalLoan, OriginalReceipt, OriginalRecords, OriginalSearchResults, queueCount, useCounts } from "./original-records";
import { OriginalAssignments, OriginalCollections, OriginalKyc, OriginalNotifications, OriginalOverview, OriginalProducts, OriginalReconciliation, OriginalSettings } from "./original-operations";
import { OriginalAccounting, OriginalAudit, OriginalReports } from "./original-reports";
import { OriginalSignIn } from "./original-signin";
import { EmptyState, initials, NoAccess, PageIntro, useTheme } from "./ui";

// Who sees which screen. It mirrors the roles on each of the original's own endpoints, which check again on every request.
const lead = ["admin", "manager"], staff = [...lead, "officer"], everyone = [...staff, "collector", "accountant", "client", "marketing"];
interface Place { id: string; label: string; icon: typeof Users; roles: string[]; badge?: ["applications" | "loans" | "payments", string] }
const groups: { label: string; items: Place[] }[] = [
  { label: "", items: [{ id: "overview", label: "Overview", icon: LayoutDashboard, roles: everyone }] },
  { label: "Lending", items: [
    { id: "clients", label: "Clients", icon: Users, roles: staff },
    { id: "kyc", label: "Identity checks", icon: IdCard, roles: staff },
    { id: "applications", label: "Applications", icon: ClipboardList, roles: [...staff, "client"] },
    { id: "approvals", label: "Approvals", icon: ClipboardCheck, roles: lead, badge: ["applications", "in_review"] },
    { id: "products", label: "Loan products", icon: Calculator, roles: [...staff, "accountant", "marketing", "client"] },
  ] },
  { label: "Operations", items: [
    { id: "payouts", label: "Payouts", icon: ArrowDownToLine, roles: lead, badge: ["loans", "approved"] },
    { id: "loans", label: "Loans", icon: Banknote, roles: [...staff, "collector", "client"], badge: ["loans", "overdue"] },
    { id: "collections", label: "Collections", icon: WalletCards, roles: [...staff, "collector"] },
    { id: "payments", label: "Payments", icon: ReceiptText, roles: [...staff, "accountant"] },
    { id: "assignments", label: "Assignments", icon: RouteIcon, roles: lead },
    { id: "reconciliation", label: "Reconciliation", icon: Scale, roles: [...lead, "accountant"], badge: ["payments", "pending_reconciliation"] },
  ] },
  { label: "Management", items: [
    { id: "reports", label: "Reports", icon: FileBarChart, roles: [...staff, "collector", "accountant"] },
    { id: "accounting", label: "Accounting", icon: BookOpen, roles: [...lead, "accountant"] },
    { id: "audit", label: "Audit trail", icon: ScrollText, roles: [...staff, "accountant"] },
  ] },
  { label: "Administration", items: [{ id: "settings", label: "Settings", icon: Settings2, roles: everyone }] },
];
const searchers = [...staff, "accountant", "client"];
const places = groups.flatMap((g) => g.items);
export const sectionsFor = (roles: string[]) => places.filter((p) => p.roles.some((r) => roles.includes(r))).map((p) => p.id);

// ---------------------------------------------------------------- Who is signed in
/** One identity for the page. It empties everything read for one person before the next person's screens open. */
let identity: Promise<Identity> | undefined;
function openIdentity(client: QueryClient): Promise<Identity> | undefined {
  const host = hostConfig();
  if (host.status !== "ready") return undefined;
  return identity ??= firebaseProvider(host.firebase, host.emulator).then((provider) => createIdentity(provider, host.apiOrigin, () => {
    void client.cancelQueries({ queryKey: ["original"] }); client.removeQueries({ queryKey: ["original"] }); client.getMutationCache().clear();
  }));
}
function Card({ title, children }: { title: string; children: ReactNode }) {
  return <div className="auth-screen"><div className="auth-card"><BrandLogo className="auth-logo" /><h1 className="display-title">{title}</h1>{children}</div></div>;
}
const Opening = () => <div className="auth-screen opening" role="status"><BrandSymbol tone="dark" /><p>Opening Upfund…</p></div>;

export function OriginalWorkspace() {
  const host = hostConfig(), client = useQueryClient();
  const [who, setWho] = useState<Identity | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => { let here = true; openIdentity(client)?.then((i) => { if (here) setWho(i); }, () => { identity = undefined; if (here) setFailed(true); }); return () => { here = false; }; }, [client]);
  useEffect(() => { if (host.status === 'off' && !isUpfund()) window.location.replace('/'); }, [host.status]);
  if (host.status === "invalid") return <Card title="Upfund cannot open here"><p role="alert">{host.problem}</p><p>Nothing was loaded.</p></Card>;
  if (host.status === "ready") {
    if (failed) return <Card title="Sign-in did not load"><p role="alert">Check your connection, then try again.</p><button type="button" className="button button-primary" onClick={() => window.location.reload()}>Try again</button></Card>;
    return who ? <SignedIn identity={who} google={host.google} /> : <Opening />;
  }
  if (isUpfund()) return <Session account={{ name: "Local check", email: null }} onSignOut={null} />;
  return <Card title="Real workspace"><p role="status">Not connected. This opens at Upfund's own address, with Upfund's own accounts.</p><p>To look around with invented people and money, open the demo.</p><a href="/demo/trial/" className="button button-primary">Open the demo</a><p><a href="/">Open original Upfund</a></p></Card>;
}
function SignedIn({ identity: who, google }: { identity: Identity; google: boolean }) {
  const state = useSyncExternalStore(who.subscribe, who.state, who.state);
  if (state.status === "loading") return <Opening />;
  if (state.status === "signed-out") return <OriginalSignIn identity={who} google={google} notice={state.notice} />;
  const { user } = state;
  // A new person gets a new tree: no open form, receipt or typed text carries over.
  return <Session key={state.epoch} account={{ name: user.name ?? user.email ?? "Upfund staff", email: user.email }} onSignOut={() => void who.signOut()} />;
}
interface Account { name: string; email: string | null }
function Session({ account, onSignOut }: { account: Account; onSignOut: (() => void) | null }) {
  const me = useQuery({ ...meQuery, queryKey: ["original", "session"], retry: false, staleTime: Infinity });
  if (me.data) return <Shell me={me.data} account={account} onSignOut={onSignOut} />;
  if (!me.isError) return <Opening />;
  const problem = toApiError(me.error);
  return (
    <Card title={problem.code === "FORBIDDEN" ? "No access yet" : "Upfund did not answer"}>
      <p role="alert">{problem.message}</p>{account.email && <p>Signed in as {account.email}.</p>}
      <button type="button" className="button button-primary" onClick={() => void me.refetch()} disabled={me.isFetching}>Try again</button>
      {onSignOut && <button type="button" className="button button-outline" onClick={onSignOut}>Use another account</button>}
    </Card>
  );
}

// ---------------------------------------------------------------- The workspace
interface Done { text: string; link?: { section: string; id: string; label: string } }
/** Says what the original said, and offers the record it made. */
function outcome(action: OriginalAction, result: unknown): Done {
  const r = (typeof result === "object" && result !== null ? result : {}) as Row, id = typeof r["id"] === "string" ? r["id"] : "", status = String(r["applicationStatus"] ?? r["status"] ?? "").replaceAll("_", " ");
  if (action === "registerClient") return { text: "Client added.", link: { section: "clients", id, label: "Open client" } };
  if (action === "createApplication") return { text: "Draft saved.", link: { section: "applications", id, label: "Open application" } };
  if (action === "decideApplication" && typeof r["loanId"] === "string") return { text: "Approved. The loan is ready to pay out.", link: { section: "loans", id: r["loanId"], label: "Open loan" } };
  if (action === "importClients") return { text: r["created"] === false ? "This file was already imported. Nothing was added twice." : `${String(r["importedCount"])} clients imported.` };
  if (action === "disburse") return { text: r["created"] === false ? "This loan was already paid out. It was not paid twice." : "Paid out successfully." };
  if (action === "reversePayment") return { text: r["created"] === false ? "This payment was already reversed." : "Payment reversed. The loan is back to where it was." };
  if (action === "postBatch" || action === "decideBatch") return { text: r["status"] === "variance" ? "Batch sent for review: the amounts differ. Another manager must decide." : `Batch ${status}.` };
  return { text: status ? `Saved. Now ${status}.` : "Saved." };
}

function Shell({ me, account, onSignOut }: { me: Me; account: Account; onSignOut: (() => void) | null }) {
  const { search } = useOriginalSearch(), client = useQueryClient(), theme = useTheme(), drawer = useRef<HTMLElement>(null);
  const allowed = sectionsFor(me.roles), section = search.section ?? "overview", place = places.find((p) => p.id === section), marketing = roleIs(me, "marketing");
  const [menu, setMenu] = useState(false), [form, setForm] = useState<{ action: OriginalAction; initial: Record<string, string> } | null>(null), [done, setDone] = useState<Done | null>(null), [receipt, setReceipt] = useState<Row | null>(null);
  const counts = useCounts(!marketing), notices = useOriginal(["notifications", false], (a) => a.notifications());
  const branches = useOriginal(["branches"], (a) => a.branches()), [branch, setBranch] = useState("");
  const admin = roleIs(me, "admin"), branchName = branches.data?.find((b) => b.id === me.branchId)?.name ?? (me.branchId ? "Your branch" : "All branches");
  const title = section === "notifications" ? "Notifications" : section === "search" ? "Search" : place?.label ?? "Upfund";
  useEffect(() => { document.title = `${title} — Upfund`; setDone(null); }, [title, search.id]);
  useEffect(() => {
    if (!menu) return;
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    document.addEventListener("keydown", close); drawer.current?.querySelector<HTMLButtonElement>(".close-menu")?.focus();
    return () => document.removeEventListener("keydown", close);
  }, [menu]);
  const open: OpenForm = (action, initial = {}) => { setDone(null); setForm({ action, initial }); };
  async function chooseBranch(id: string) {
    setBranch(id); (await originalApi()).scope.branchId = id || null;
    await client.resetQueries({ predicate: (q) => q.queryKey[0] === "original" && !["session", "branches"].includes(String(q.queryKey[1])) });
  }
  function finish(action: OriginalAction, result: unknown, sent: Record<string, string>) {
    setForm(null);
    if (action === "recordPayment") { setReceipt({ ...(result as Row), amount: Number(sent["amount"]), paymentMethod: sent["method"], ...(sent["about"] ? { clientName: sent["about"] } : {}) }); setDone({ text: (result as Row)["created"] === false ? "This payment was already saved. It was not recorded twice." : "Payment recorded." }); return; }
    setDone(outcome(action, result));
  }
  const screen = { me, open };
  function body() {
    if (section === "notifications") return <OriginalNotifications />;
    if (section === "search") return searchers.some((r) => me.roles.includes(r)) ? <SearchPage /> : <NoAccess what="Search" />;
    if (!place) return <EmptyState title="Page not found" detail="Choose a page from the menu." />;
    if (!allowed.includes(section)) return <NoAccess what={place.label} />;
    const id = search.id;
    switch (section) {
      case "overview": return <OriginalOverview {...screen} />;
      case "clients": return id ? <OriginalClient key={id} id={id} {...screen} /> : <OriginalRecords name="clients" {...screen} />;
      case "applications": return id ? <OriginalApplication key={id} id={id} {...screen} /> : <OriginalRecords name="applications" {...screen} />;
      case "loans": return id ? <OriginalLoan key={id} id={id} {...screen} /> : <OriginalRecords name="loans" {...screen} />;
      case "approvals": return <OriginalRecords name="applications" title="Approvals" fixedQueue="in_review" {...screen} />;
      case "payouts": return <OriginalRecords name="loans" title="Payouts" fixedQueue="approved" {...screen} />;
      case "payments": return <OriginalRecords name="payments" {...screen} />;
      case "kyc": return <OriginalKyc {...screen} />;
      case "products": return <OriginalProducts {...screen} />;
      case "collections": return <OriginalCollections {...screen} />;
      case "assignments": return <OriginalAssignments {...screen} />;
      case "reconciliation": return <OriginalReconciliation {...screen} />;
      case "reports": return <OriginalReports {...screen} />;
      case "accounting": return <OriginalAccounting {...screen} />;
      case "audit": return <OriginalAudit />;
      default: return <OriginalSettings {...screen} account={account} />;
    }
  }
  const unread = notices.data?.unreadCount ?? 0;
  return (
    <div className="app-shell">
      <aside ref={drawer} className={`sidebar ${menu ? "sidebar-open" : ""}`}>
        <div className="brand-lockup"><BrandSymbol tone="dark" label="Upfund" /><strong aria-hidden="true">up<i>fund</i></strong><button type="button" className="icon-button icon-button-dark close-menu" aria-label="Close menu" onClick={() => setMenu(false)}><X size={18} /></button></div>
        <div className="branch-switcher"><span className="small-label">BRANCH</span>
          <div className="branch-button"><span className="branch-dot" />{admin ? <select aria-label="Branch" value={branch} onChange={(e) => void chooseBranch(e.target.value)}><option value="">All branches</option>{(branches.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select> : branchName}</div></div>
        <nav className="side-nav" aria-label="Primary navigation">{groups.map((g) => { const items = g.items.filter((i) => allowed.includes(i.id)); return items.length > 0 && <div key={g.label}>{g.label && <div className="nav-group-label">{g.label}</div>}{items.map(({ id, label, icon: Icon, badge }) => {
          const n = badge && queueCount(counts.data, badge[0], badge[1]);
          return <Link key={id} to="/upfund" search={id === "overview" ? {} : { section: id }} aria-current={section === id ? "page" : undefined} className={`nav-item ${section === id ? "nav-item-active" : ""}`} onClick={() => setMenu(false)}><Icon size={17} /><span>{label}</span>{n ? <em>{n}</em> : null}</Link>;
        })}</div>; })}</nav>
        <div className="sidebar-bottom"><div className="user-context"><div className="avatar avatar-sidebar">{initials(account.name)}</div><div><strong>{account.name}</strong><span data-testid="real-role">{me.roles.filter((r) => r !== "staff").join(", ")}</span></div>{onSignOut && <button type="button" className="icon-button icon-button-dark" aria-label="Sign out" onClick={onSignOut}><LogOut size={17} /></button>}</div></div>
      </aside>
      {menu && <button type="button" className="mobile-scrim" aria-label="Close navigation" onClick={() => setMenu(false)} />}
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left"><button type="button" className="mobile-menu icon-button" aria-label="Open navigation" aria-expanded={menu} onClick={() => setMenu(true)}><Menu size={19} /></button><BrandSymbol tone="dark" className="topbar-symbol" /><div><span className="breadcrumb">{admin ? branches.data?.find((b) => b.id === branch)?.name ?? "All branches" : branchName} / {title}</span><h1>{title}</h1></div></div>
          <div className="topbar-actions">
            {!onSignOut && <span className="demo-label">Local check</span>}
            {searchers.some((r) => me.roles.includes(r)) && <Link to="/upfund" search={{ section: "search" }} className="icon-button" aria-label="Search everything"><Search size={18} /></Link>}
            <Link to="/upfund" search={{ section: "notifications" }} className="icon-button notification-button" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}><Bell size={18} />{unread > 0 && <span />}</Link>
            <button type="button" className="icon-button theme-toggle" aria-pressed={theme.dark} aria-label={theme.dark ? "Switch to light mode" : "Switch to dark mode"} onClick={() => theme.setDark(!theme.dark)}>{theme.dark ? <Sun size={18} /> : <Moon size={18} />}</button>
          </div>
        </header>
        <div className="page-content">
          {done && <div className="success-banner" role="status"><span>{done.text}{done.link && <> <Link to="/upfund" search={{ section: done.link.section, id: done.link.id }}>{done.link.label}</Link></>}</span><button type="button" aria-label="Dismiss" onClick={() => setDone(null)}><X size={15} /></button></div>}
          {body()}
        </div>
      </main>
      {form && <OriginalForm action={form.action} me={me} initial={form.initial} onClose={() => { setForm(null); void client.invalidateQueries({ queryKey: ["original"] }); }} onDone={finish} />}
      {receipt && <OriginalReceipt row={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}
function SearchPage() {
  const { search, set } = useOriginalSearch();
  return <div className="content-stack"><SearchField label="Search everything" placeholder="Name, reference or receipt number" value={search.q ?? ""} onSearch={(q) => set({ q: q || undefined })} />{search.q ? <OriginalSearchResults q={search.q} /> : <PageIntro title="Search" />}</div>;
}
