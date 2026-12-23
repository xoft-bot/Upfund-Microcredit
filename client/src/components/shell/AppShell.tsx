import { useEffect, useRef, useState } from 'react';
import { NavLink, Link, Outlet, useLocation } from 'react-router-dom';
import type { AuthIdentity } from '../../services/firebase.js';
import { useQueueCounts, type QueueCountsState } from '../../hooks/useQueueCounts.js';
import { breadcrumbsFor, countFor, countsEnabled, hasBottomBar, hasSearch, isRole, navFor, navGroupsFor, type NavItem, type Role } from '../../config/navConfig.js';
import { GlobalSearch } from './GlobalSearch.js';
import { BranchSelector } from './BranchSelector.js';
import { getNotifications } from '../../services/api.js';

export interface ShellProps {
  identity: AuthIdentity;
  email?: string;
  backendLive: boolean;
  identityError: string;
  onSignOut: () => void;
  getToken: () => Promise<string>;
  versionLabel: string;
  branches: ReadonlyArray<{ id: string; code: string; name: string }>;
  selectedBranchId?: string;
  onSelectBranch: (branchId: string) => void;
}
/** Passed to every route via <Outlet context>. Read it with useOutletContext<ShellOutletContext>(). */
export type ShellOutletContext = QueueCountsState & { role: Role; countsEnabled: boolean; getToken: () => Promise<string>; permissions: readonly string[]; branchId: string | null; clientId: string | null; userId: string | null; branches: ReadonlyArray<{ id: string; code: string; name: string }>; selectedBranchId?: string };

function Badge({ item, counts, unreadCount }: { item: NavItem; counts: QueueCountsState['counts']; unreadCount: number }) {
  if (item.inboxBadge) return unreadCount > 0 ? <span className="nav-badge" aria-label={`${unreadCount} unread notifications`}>{unreadCount > 99 ? '99+' : unreadCount}</span> : null;
  if (!item.badge) return null;
  const value = countFor(counts, item.badge);
  if (!value) return null;
  return <span className="nav-badge" aria-label={`${value} waiting`}>{value > 99 ? '99+' : value}</span>;
}

export function AppShell({ identity, email, backendLive, identityError, onSignOut, getToken, versionLabel, branches, selectedBranchId, onSelectBranch }: ShellProps) {
  // The signed-in server-resolved identity is the only source of a user's role.
  // Browser storage must not make the navigation display a different role from
  // the one the API authorizes.
  const role: Role = isRole(identity.role) ? identity.role : 'client';
  const items = navFor(role);
  const groups = navGroupsFor(role);
  const enabled = countsEnabled(role);
  const queueCounts = useQueueCounts(getToken, enabled);
  const [drawer, setDrawer] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const knownUnread = useRef<number | null>(null);
  const location = useLocation();
  useEffect(() => { setDrawer(false); }, [location.pathname]);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const result = await getNotifications(await getToken(), { limit: 1 });
        if (!active) return;
        const newest = result.items[0];
        if (knownUnread.current !== null && result.unreadCount > knownUnread.current && typeof Notification !== 'undefined' && Notification.permission === 'granted' && newest) {
          const notice = new Notification(newest.title, { body: newest.body, tag: newest.id });
          notice.onclick = () => { window.focus(); window.location.assign(newest.href); };
        }
        knownUnread.current = result.unreadCount;
        setUnreadCount(result.unreadCount);
      }
      catch { if (active) setUnreadCount(0); }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [getToken, identity.uid]);

  const crumbs = breadcrumbsFor(role, location.pathname);
  const bottomItems = hasBottomBar(role) ? items.filter((item) => !item.inboxBadge).slice(0, 4) : [];
  // Manager is pinned to their own branch regardless of the picker (branch isolation);
  // everyone else (admin, with the cross-branch picker) uses whatever's selected.
  const effectiveBranchId = (role === 'manager' && identity.branchId) ? identity.branchId : selectedBranchId;
  const filteredBranches = role === 'manager' && effectiveBranchId ? branches.filter(b => b.id === effectiveBranchId || b.name === effectiveBranchId) : branches;
  const context: ShellOutletContext = { ...queueCounts, role, countsEnabled: enabled, getToken, permissions: identity.permissions ?? [], branchId: effectiveBranchId ?? null, clientId: identity.clientId ?? null, userId: identity.userId ?? null, branches: filteredBranches, selectedBranchId: effectiveBranchId };

  return (
    <div className={`app-shell${bottomItems.length ? ' has-bottom-bar' : ''}`}>
      <header className="topbar">
        <button className="topbar-menu" type="button" aria-label="Menu" aria-expanded={drawer} onClick={() => setDrawer((open) => !open)}>
          <span /><span /><span />
        </button>
        <Link className="topbar-brand" to="/">Upfund</Link>
        <BranchSelector branches={branches} selectedBranchId={selectedBranchId} onSelect={onSelectBranch} />
        {hasSearch(role) && <GlobalSearch role={role} getToken={getToken} />}
        <div className="topbar-user">
          <span className="topbar-who">{email ?? identity.uid}</span>
          <span className="topbar-meta">{identity.role}, branch {identity.branchId ?? 'none'}</span>
        </div>
        <span className={`topbar-status${backendLive ? '' : ' is-down'}`} role="status" title={backendLive ? 'Backend live' : 'Backend unavailable'}>
          <span className="dot" />{backendLive ? 'Live' : 'Offline'}
        </span>
        <button className="topbar-signout" type="button" onClick={onSignOut}>Sign out</button>
      </header>

      <div className="shell-body">
        {drawer && <button className="drawer-scrim" type="button" aria-label="Close menu" onClick={() => setDrawer(false)} />}
        <nav className={`sidebar${drawer ? ' is-open' : ''}`} aria-label="Main">
          {groups.map((group) => (
            <section className="nav-group" key={group.id} aria-labelledby={`nav-group-${group.id}`}>
              <h2 id={`nav-group-${group.id}`} className="nav-group-label">{group.label}</h2>
              <ul>
                {group.items.map((item) => (
                  <li key={item.id}>
                    <NavLink to={item.path} end={item.path === '/' || item.id === 'classic'} className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}>
                      <span>{item.label}</span>
                      <Badge item={item} counts={queueCounts.counts} unreadCount={unreadCount} />
                    </NavLink>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>

        <div className="shell-main">
          <nav className="crumbs" aria-label="Breadcrumb">
            <ol>
              {crumbs.map((crumb, index) => (
                <li key={crumb.path}>
                  {index === crumbs.length - 1 ? <span aria-current="page">{crumb.label}</span> : <Link to={crumb.path}>{crumb.label}</Link>}
                </li>
              ))}
            </ol>
          </nav>
          {identityError && <p className="form-error" role="status">{identityError}</p>}
          <div className="shell-content"><Outlet context={context} /></div>
          <footer className="footer">{versionLabel} · Backend: {backendLive ? 'Live' : 'Unavailable'}</footer>
        </div>
      </div>

      {bottomItems.length > 0 && (
        <nav className="bottombar" aria-label="Quick navigation">
          {bottomItems.map((item) => (
            <NavLink key={item.id} to={item.path} end={item.path === '/'} className={({ isActive }) => `bottombar-link${isActive ? ' is-active' : ''}`}>
              <span>{item.label}</span>
              <Badge item={item} counts={queueCounts.counts} unreadCount={unreadCount} />
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}
