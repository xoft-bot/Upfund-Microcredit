import { createFileRoute, Link, Outlet, redirect, useLocation, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { ArrowDownToLine, Banknote, Bell, BookOpen, Calculator, CalendarDays, ClipboardCheck, ClipboardList, FileBarChart, IdCard, LayoutDashboard, LogOut, Menu, MessageSquare, Moon, PanelLeftClose, PanelLeftOpen, ReceiptText, Scale, ScrollText, Settings2, Smartphone, Sun, Undo2, Users, UsersRound, WalletCards, X } from "lucide-react";
import { BrandLogo, BrandSymbol } from "@/components/brand/logo";
import { supabase } from "@/integrations/supabase/client";
import { actions, branchesQuery, has, isTrial, meQuery, notificationsQuery, summaryQuery, type Capability } from "@/lib/workspace";
import { chooseAdapter, demoSignIn, session } from "@/lib/api/mode";
import { allowed, previewLayouts, roleLabel, viewRole, type Permission } from "@/lib/permissions";
import { readListSearch, useTrail } from "@/components/workspace/lists";
import { ErrorState, RoleContext, initials, useDialog, useTheme } from "@/components/workspace/ui";

// Reviewer controls and invented records are fetched only while trial data is on.
const TrialPanel = lazy(() => import("@/components/workspace/trial"));

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  validateSearch: readListSearch,
  beforeLoad: async () => {
    // Trial data holds no real record, so it needs no account. Stored records always do.
    if (isTrial()) return;
    if (!demoSignIn) throw redirect({ to: "/trial" });
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
  },
  component: AuthenticatedLayout,
});

type NavPath = "/overview" | "/clients" | "/kyc" | "/applications" | "/approvals" | "/products" | "/disbursements" | "/loans" | "/collections" | "/payments" | "/field" | "/calendar" | "/messages" | "/reconciliation" | "/corrections" | "/reports" | "/accounting" | "/team" | "/audit";
interface NavItem { to: NavPath; label: string; icon: typeof LayoutDashboard; needs?: Permission; part?: Capability }
const navGroups: { label: string; items: NavItem[] }[] = [
  { label: "", items: [{ to: "/overview", label: "Overview", icon: LayoutDashboard }] },
  { label: "Lending", items: [
    { to: "/clients", label: "Clients", icon: Users },
    { to: "/kyc", label: "Identity checks", icon: IdCard },
    { to: "/applications", label: "Applications", icon: ClipboardList },
    { to: "/approvals", label: "Approvals", icon: ClipboardCheck },
    { to: "/products", label: "Loan products", icon: Calculator },
  ] },
  { label: "Operations", items: [
    { to: "/disbursements", label: "Payouts", icon: ArrowDownToLine },
    { to: "/loans", label: "Loans", icon: Banknote },
    { to: "/collections", label: "Collections", icon: WalletCards },
    { to: "/payments", label: "Payments", icon: ReceiptText },
    { to: "/field", label: "Field collections", icon: Smartphone, needs: "recordPayment", part: "offline" },
    { to: "/calendar", label: "Calendar", icon: CalendarDays },
    { to: "/messages", label: "Messages", icon: MessageSquare, part: "messages" },
    { to: "/reconciliation", label: "Reconciliation", icon: Scale },
    { to: "/corrections", label: "Corrections", icon: Undo2, part: "corrections" },
  ] },
  { label: "Management", items: [
    { to: "/reports", label: "Reports", icon: FileBarChart },
    { to: "/accounting", label: "Accounting", icon: BookOpen, needs: "viewFinance" },
    { to: "/team", label: "Team", icon: UsersRound, needs: "viewTeam" },
    { to: "/audit", label: "Audit trail", icon: ScrollText, needs: "viewFinance" },
  ] },
];
const navItems = navGroups.flatMap((g) => g.items);
const previewKey = "upfund-preview-layout";

function useSignOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return async () => {
    if (isTrial()) { await navigate({ to: "/trial", replace: true }); chooseAdapter("cloud"); queryClient.clear(); session.set(false); return; }
    await queryClient.cancelQueries();
    queryClient.clear();
    session.set(false);
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };
}

function AuthenticatedLayout() {
  const me = useQuery(meQuery);
  const signOut = useSignOut();
  if (me.isLoading) return <div className="auth-screen opening" role="status"><BrandSymbol tone="dark" /><p>Loading workspace…</p></div>;
  if (me.isError && !me.data && !session.ended()) return <div className="auth-screen"><div className="auth-card"><ErrorState onRetry={() => me.refetch()} /><button className="button button-outline" onClick={signOut}>Sign out</button></div></div>;
  if (me.data && !me.data.roles.includes("staff")) {
    return (
      <div className="auth-screen">
        <div className="auth-card">
          <BrandLogo className="auth-logo" />
          <h1 className="display-title">Waiting for approval</h1>
          <p>You're signed in as {me.data.email}. An Upfund admin needs to approve your access before you can see the workspace.</p>
          <button className="button button-outline" onClick={signOut}>Sign out</button>
          {isTrial() && <TrialMarker />}
        </div>
      </div>
    );
  }
  return <Shell />;
}

/** The small marker that is always in view while invented records are on. It opens the reviewer controls. */
function TrialMarker() {
  const [open, setOpen] = useState(false);
  return <><button className="trial-marker" onClick={() => setOpen(true)} data-testid="trial-marker">Demo data</button>{open && <Suspense fallback={<span className="trial-opening" role="status">Opening…</span>}><TrialPanel onClose={() => setOpen(false)} /></Suspense>}</>;
}

/** Covers the workspace when a session ends. The page underneath stays as it was, so a half-filled form is not lost. */
function SessionEnded() {
  const ended = useSyncExternalStore(session.subscribe, session.ended, () => false);
  return ended ? <SessionDialog /> : null;
}
function SessionDialog() {
  const queryClient = useQueryClient(), signOut = useSignOut(), ref = useDialog(() => undefined);
  async function resume() {
    if (isTrial()) { (await import("@/lib/api/trial/adapter")).trial().resume(); await queryClient.invalidateQueries(); return; }
    await signOut();
  }
  return (
    <div className="modal-backdrop session-backdrop"><section ref={ref} className="modal-card" role="dialog" aria-modal="true" aria-label="Your session ended" data-testid="session-ended">
      <div className="modal-header"><div><h2>Your session ended</h2></div></div>
      <div className="modal-form"><p className="settings-copy">{isTrial() ? "Sign in again to carry on. What you had typed is still here." : "Sign in again to carry on. Your last change was not saved."}</p><button className="button button-primary" onClick={resume} data-testid="button-resume">Sign in again</button></div>
    </section></div>
  );
}

function Shell() {
  useTrail();
  const location = useLocation();
  const signOut = useSignOut();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const { dark, setDark } = useTheme();
  const [rail, setRail] = useState(() => { try { return localStorage.getItem("upfund-rail") === "1"; } catch { return false; } });
  const toggleRail = () => setRail((on) => { try { localStorage.setItem("upfund-rail", on ? "0" : "1"); } catch { /* storage blocked: the choice lasts for this visit */ } return !on; });
  useEffect(() => {
    localStorage.removeItem("upfund-role");
    setPreview(localStorage.getItem(previewKey));
  }, []);
  const me = useQuery(meQuery);
  const summary = useQuery(summaryQuery);
  const notifications = useQuery(notificationsQuery);
  const roles = me.data?.roles ?? [];
  const unread = (notifications.data ?? []).filter((n) => !n.read).length;
  const s = summary.data;
  const badges: Record<string, number | undefined> = {
    "/kyc": s?.kyc_waiting, "/approvals": s?.in_review, "/disbursements": s?.ready_to_pay_out, "/collections": s?.overdue_count, "/reconciliation": s?.reconciliations_waiting,
  };
  const visible = (i: NavItem) => (!i.needs || allowed(roles, i.needs)) && (!i.part || has(i.part));
  const queryClient = useQueryClient();
  const branches = useQuery({ ...branchesQuery, enabled: has("branches") });
  const branchName = !has("branches") ? "Kampala Central" : branches.data?.find((b) => b.id === me.data?.branchId)?.name ?? "All branches";
  async function changeBranch(id: string) { await actions.setBranch(id || null); await queryClient.invalidateQueries(); }
  const openMenu = () => setMobileOpen(true);
  useEffect(() => { if (!mobileOpen) return; const close = (e: KeyboardEvent) => { if (e.key === "Escape") setMobileOpen(false); }; document.addEventListener("keydown", close); return () => document.removeEventListener("keydown", close); }, [mobileOpen]);
  const path = location.pathname;
  const pageTitle = path === "/overview" ? "Overview" : path === "/settings" ? "Settings" : path === "/notifications" ? "Notifications" : navItems.find((i) => path === i.to || path.startsWith(`${i.to}/`))?.label ?? "Workspace";
  // Everyone sees the layout of their own assigned role. Only an administrator may preview another layout; it never changes permissions.
  const isAdmin = roles.includes("admin");
  const own = roleLabel(roles);
  const role = viewRole(roles, preview);

  function changePreview(next: string) {
    const value = next === own ? null : next;
    setPreview(value);
    if (value) localStorage.setItem(previewKey, value); else localStorage.removeItem(previewKey);
  }

  return (
    <RoleContext.Provider value={role}>
      <div className={`app-shell ${rail ? "app-rail" : ""}`}>
        <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
          <div className="brand-lockup">
            <BrandSymbol tone="dark" label="Upfund" />
            <strong aria-hidden="true">up<i>fund</i></strong>
            <button type="button" className="icon-button icon-button-dark collapse-button" onClick={toggleRail} aria-label={rail ? "Expand menu" : "Collapse menu"} aria-expanded={!rail} data-testid="button-collapse">{rail ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}</button>
            <button type="button" className="icon-button icon-button-dark close-menu" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X size={18} /></button>
          </div>
          <div className="branch-switcher">
            <span className="small-label">ACTIVE BRANCH</span>
            {has("branches") && allowed(roles, "allBranches") ? <div className="branch-button"><span className="branch-dot" /><select aria-label="Branch" value={me.data?.branchId ?? ""} onChange={(e) => void changeBranch(e.target.value)} data-testid="select-branch"><option value="">All branches</option>{(branches.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div> : <div className="branch-button"><span className="branch-dot" /> {branchName}</div>}
          </div>
          <nav className="side-nav" aria-label="Primary navigation">
            {navGroups.map((group) => <div key={group.label}>
              {group.label && <div className="nav-group-label">{group.label}</div>}
              {group.items.filter(visible).map(({ to, label, icon: Icon }) => <Link key={to} to={to} aria-current={path === to ? "page" : undefined} title={rail ? label : undefined} className={`nav-item ${path === to || path.startsWith(`${to}/`) ? "nav-item-active" : ""}`} onClick={() => setMobileOpen(false)}>
                <Icon size={17} /><span>{label}</span>
                {badges[to] ? <em>{badges[to]}</em> : null}
              </Link>)}
            </div>)}
            <div className="nav-group-label">Administration</div>
            <Link to="/settings" title={rail ? "Settings" : undefined} className={`nav-item ${path === '/settings' ? 'nav-item-active' : ''}`} onClick={() => setMobileOpen(false)}><Settings2 size={17} /><span>Settings</span></Link>
          </nav>
          <div className="sidebar-bottom">
            <div className={`connection-state ${summary.isError ? "connection-offline" : ""}`}>
              <span className="connection-dot" /><span>{summary.isLoading ? "Connecting…" : summary.isError ? "Offline" : "Connected"}</span>
            </div>
            <div className="user-context">
              <div className="avatar avatar-sidebar">{initials(me.data?.name ?? "U")}</div>
              <div><strong>{me.data?.name}</strong><span data-testid="real-role">{roleLabel(roles)}</span></div>
              <button className="icon-button icon-button-dark" aria-label="Sign out" onClick={signOut}><LogOut size={17} /></button>
            </div>
          </div>
        </aside>
        {mobileOpen && <button className="mobile-scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />}
        <main className="main-area">
          <header className="topbar">
            <div className="topbar-left">
              <button className="mobile-menu icon-button" onClick={openMenu} aria-label="Open navigation" aria-expanded={mobileOpen}><Menu size={19} /></button>
              <BrandSymbol tone="dark" className="topbar-symbol" />
              <div><span className="breadcrumb">{branchName} / {pageTitle}</span><h1>{pageTitle}</h1></div>
            </div>
            <div className="topbar-actions">
              {isTrial() ? <TrialMarker /> : <span className="demo-label" title="A separate workspace with its own sign-in. These are not original Upfund's records.">Demo</span>}
              <Link to="/notifications" className="icon-button notification-button" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} data-testid="link-notifications"><Bell size={18} />{unread > 0 && <span />}</Link>
              <button className="icon-button theme-toggle" onClick={() => setDark(!dark)} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} aria-pressed={dark} data-testid="button-theme">{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
              {isAdmin && (
                <div className="role-context role-context-debug" title="A testing tool for administrators. It only rearranges the overview; it never changes what you are allowed to do.">
                  <span className="small-label">DEBUG · PREVIEW LAYOUT</span>
                  <select value={role} onChange={(e) => changePreview(e.target.value)} aria-label="Debug: preview another role's layout" data-testid="select-preview-layout">
                    {previewLayouts.map((o) => <option key={o} value={o}>{o === own ? `${o} (you)` : o}</option>)}
                  </select>
                </div>
              )}
            </div>
          </header>
          <div className="page-content"><Outlet /></div>
        </main>
        <SessionEnded />
      </div>
    </RoleContext.Provider>
  );
}
