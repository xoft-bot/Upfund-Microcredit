import { createContext, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useIsFetching, useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { Link, useNavigate, useSearch, type LinkProps } from "@tanstack/react-router";
import { Check, CircleAlert, Download, Loader2, Lock, RefreshCw, Unplug, X } from "lucide-react";
import { allowed, friendlyError, type Permission } from "@/lib/permissions";
import { Field } from "./inputs";
import { isUpfund } from "@/lib/api/upfund/config";
import { has, meQuery, settingsQuery, type Capability, type PaymentMethod } from "@/lib/workspace";

export const RoleContext = createContext("Branch manager");

export function money(value: number | undefined | null) {
  if (value === undefined || value === null || !Number.isFinite(value)) return "—";
  return `UGX ${new Intl.NumberFormat("en-UG", { maximumFractionDigits: 0 }).format(value)}`;
}
export function compactMoney(value: number | undefined | null) {
  if (value === undefined || value === null || !Number.isFinite(value)) return "—";
  if (value >= 1e9) return `UGX ${(value / 1e9).toFixed(2)}bn`;
  if (value >= 1000000) return `UGX ${(value / 1000000).toFixed(1)}m`;
  if (value >= 1000) return `UGX ${(value / 1000).toFixed(0)}k`;
  return money(value);
}
const kampala = "Africa/Kampala";
export function dateLabel(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value.length === 10 ? `${value}T12:00:00+03:00` : value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: kampala }).format(date);
}
export function timeLabel(value?: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: kampala }).format(new Date(value));
}
/** Today's date in Kampala as YYYY-MM-DD. */
export function kampalaToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: kampala }).format(new Date());
}
export function relativeTime(value?: string) {
  if (!value) return "Recently";
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return value;
  const minutes = Math.max(1, Math.round((Date.now() - then) / 60000));
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)}h ago`;
  return `${Math.round(minutes / 1440)}d ago`;
}
export function initials(name: string) {
  return name.split(" ").slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

const tones: Record<string, "danger" | "success" | "warn" | "neutral"> = {
  overdue: "danger", declined: "danger", rejected: "danger", written_off: "danger", variance: "danger", reversed: "danger",
  active: "success", approved: "success", completed: "success", disbursed: "success", verified: "success", matched: "success", posted: "success", paid: "success",
  confirmed: "success", sent: "success", held: "success", synced: "success", failed: "danger", unmatched: "warn", waiting: "warn", requested: "warn", syncing: "warn", saved_on_device: "warn", explained: "neutral", released: "neutral",
  submitted: "warn", under_review: "warn", pending: "warn", late: "warn", draft: "neutral", upcoming: "neutral", closed: "neutral",
};
export function StatusPill({ value }: { value?: string }) {
  const tone = tones[value ?? ""] ?? "neutral";
  return <span data-testid={`status-pill-${value || "unknown"}`} className={`status-pill status-${tone}`}>{value?.replace(/_/g, " ") || "unknown"}</span>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-muted ${className}`} aria-hidden="true" />;
}

export function EmptyState({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
  return (
    <div className="empty-state" data-testid="state-empty">
      <h3>{title}</h3>
      <p>{detail}</p>
      {action}
    </div>
  );
}

/** Placeholders in the shape of what is coming, so the page does not jump when it arrives. */
export type Shape = "table" | "cards" | "list";
export function ShapeSkeleton({ shape = "table", rows = 6 }: { shape?: Shape; rows?: number }) {
  if (shape === "cards") return <div className="client-grid" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <div className="client-card skeleton-card" key={i}><Skeleton className="h-11 w-11" /><Skeleton className="mt-3 h-4 w-2/3" /><Skeleton className="mt-2 h-3 w-1/3" /><Skeleton className="mt-5 h-3 w-full" /></div>)}</div>;
  return <div className={`skeleton-rows skeleton-${shape}`} role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <div key={i}><Skeleton className={shape === "list" ? "h-3 w-3" : "h-8 w-8"} /><span><Skeleton className="h-3.5 w-2/3" /><Skeleton className="mt-2 h-3 w-1/3" /></span><Skeleton className="h-3.5" /><Skeleton className="skeleton-wide h-3.5" /><Skeleton className="skeleton-wide h-6" /></div>)}</div>;
}

export function ErrorState({ onRetry, stale }: { onRetry?: () => void; stale?: boolean }) {
  return (
    <div className="state-panel state-error" role="alert" data-testid="state-error">
      <CircleAlert size={20} />
      <div><strong>This could not be loaded.</strong><span>{stale ? "The figures below are from before the connection was lost." : "Check your connection and try again."}</span></div>
      {onRetry && <button className="button button-ghost" onClick={onRetry} data-testid="button-retry"><RefreshCw size={15} /> Retry</button>}
    </div>
  );
}

export function NoAccess({ what }: { what: string }) {
  return (
    <div className="empty-state" data-testid="state-no-access">
      <div className="empty-icon"><Lock size={21} /></div>
      <h3>Not available for your role</h3>
      <p>{what} is limited to certain roles. Ask an administrator if you need it.</p>
    </div>
  );
}

/** Shown when the records in use cannot serve a part of the workspace. */
export function Unavailable({ what }: { what: string }) {
  return (
    <div className="empty-state" data-testid="state-unavailable">
      <div className="empty-icon"><Unplug size={21} /></div>
      <h3>Not available yet</h3>
      <p>{what} will work here once Upfund's own records are connected.</p>
    </div>
  );
}
export function Guard({ capability, what, title, children }: { capability: Capability; what: string; title: string; children: ReactNode }) {
  return has(capability) ? <>{children}</> : <div className="content-stack"><PageIntro title={title} /><section className="panel"><Unavailable what={what} /></section></div>;
}

/** The scrolling frame around a table. It copies each column's heading onto its cells, so a row still reads clearly when it stacks on a phone. */
export function TableWrap({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const heads = [...(ref.current?.querySelectorAll("thead th") ?? [])].map((h) => h.textContent ?? "");
    ref.current?.querySelectorAll("tbody tr").forEach((row) => row.querySelectorAll(":scope > td").forEach((cell, i) => { if (cell instanceof HTMLElement && !cell.hasAttribute("colspan")) cell.dataset["label"] = i === 0 ? "" : heads[i] ?? ""; }));
  });
  return <div className="data-table-wrap" ref={ref}>{children}</div>;
}
/** Shows a long list a screenful at a time. */
export function usePaged<T>(rows: readonly T[], size = 25) {
  const [count, setCount] = useState(size);
  const more = rows.length > count ? <div className="more-row"><span>{count} of {rows.length} shown</span><button className="button button-small button-outline" onClick={() => setCount((c) => c + size)} data-testid="button-show-more">Show more</button></div> : null;
  return { shown: rows.slice(0, count), more };
}
/** Tabs kept in the page address, so a tab can be linked to and survives a reload. */
export function useTab<T extends string>(tabs: readonly { id: T; label: string }[]) {
  const search = useSearch({ strict: false }) as { tab?: string };
  const navigate = useNavigate();
  const tab = tabs.find((t) => t.id === search.tab)?.id ?? (tabs[0]?.id as T);
  // Bring the chosen tab into view on a narrow screen, when the bar appears and when the tab changes.
  const barRef = useCallback((box: HTMLDivElement | null) => { const on = box?.querySelector<HTMLElement>(`[data-testid="tab-${tab}"]`); if (box && on) box.scrollLeft = on.offsetLeft - box.offsetLeft - 24; }, [tab]);
  const bar = (
    <div className="tab-bar" role="tablist" ref={barRef}>
      {tabs.map((t) => <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => navigate({ to: ".", search: { tab: t.id }, replace: true, resetScroll: false })} data-testid={`tab-${t.id}`}>{t.label}</button>)}
    </div>
  );
  return { tab, bar };
}
/** Saves rows as a spreadsheet file. A leading =, +, - or @ in text is defused so a spreadsheet never runs it. */
export function csvText(head: string[], rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => { const t = v === null || v === undefined ? "" : typeof v === "string" && /^[=+\-@\t]/.test(v) ? `'${v}` : String(v); return /[",\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t; };
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
}
type Cells = (string | number | null | undefined)[][];
export function ExportButton({ name, head, rows, disabled }: { name: string; head: string[]; rows: (progress: (done: number, total: number) => void) => Cells | Promise<Cells>; disabled?: boolean | undefined }) {
  const [state, setState] = useState<{ done: number; total: number } | "failed" | null>(null), busy = state !== null && state !== "failed";
  return (
    <button type="button" className="button button-outline" disabled={disabled || busy} aria-busy={busy} data-testid={`button-export-${name}`} onClick={async () => {
      setState({ done: 0, total: 0 });
      let cells: Cells;
      try { cells = await rows((done, total) => setState({ done, total })); } catch { setState("failed"); return; }
      setState(null);
      const url = URL.createObjectURL(new Blob(["\ufeff", csvText(head, cells)], { type: "text/csv;charset=utf-8" })), a = document.createElement("a");
      a.href = url; a.download = `upfund-${name}-${kampalaToday()}.csv`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    }}>{busy ? <Loader2 size={15} className="spin" /> : <Download size={15} />} {busy ? (state.total > 500 ? `${Math.round((state.done / state.total) * 100)}%` : "Preparing…") : state === "failed" ? "Export failed · try again" : "Export"}</button>
  );
}
export const methodLabel = (m: PaymentMethod) => (m === "cash" ? "Cash" : m === "credit" ? "Client credit" : "Mobile money");

/** Keyboard behaviour for a dialog or drawer: Escape closes it, focus moves in, stays in, and returns where it was. */
export function useDialog(onClose: () => void) {
  const ref = useRef<HTMLElement>(null), close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const box = ref.current, before = document.activeElement as HTMLElement | null;
    const items = () => [...(box?.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled)") ?? [])];
    ((box?.classList.contains("drawer") ? null : box?.querySelector<HTMLElement>("form input:not(:disabled), form select:not(:disabled), form textarea")) ?? items()[0])?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      const boxes = document.querySelectorAll('[role="dialog"]');
      if (boxes[boxes.length - 1] !== box) return;
      if (e.key === "Escape") { e.preventDefault(); close.current(); }
      if (e.key === "Tab") { const all = items(), first = all[0], last = all.at(-1); if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); } }
    };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); if (before?.isConnected) before.focus({ preventScroll: true }); };
  }, []);
  return ref;
}
export function Drawer({ label, wide, onClose, children }: { label: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useDialog(onClose);
  return <div className="drawer-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><aside ref={ref} className={`drawer ${wide ? "drawer-wide" : ""}`} role="dialog" aria-modal="true" aria-label={label}>{children}</aside></div>;
}

/** Loading, error with retry, empty and loaded states for a list. */
export function Loadable<T>({ query, empty, shape, children }: { query: Pick<UseQueryResult<T[]>, "isError" | "isLoading" | "data"> & { refetch: () => unknown }; empty: ReactNode; shape?: Shape; children: (rows: T[]) => ReactNode }) {
  if (query.isError && query.data?.length) return <><ErrorState stale onRetry={() => query.refetch()} />{children(query.data)}</>;
  if (query.isError) return <ErrorState onRetry={() => query.refetch()} />;
  if (query.isLoading || !query.data) return <ShapeSkeleton shape={shape ?? "table"} />;
  if (!query.data.length) return <>{empty}</>;
  return <>{children(query.data)}</>;
}

export interface NoticeState { kind: "ok" | "error"; text: string }
export function useNotice() {
  const [notice, setNotice] = useState<NoticeState | null>(null);
  return {
    notice,
    ok: useCallback((text: string) => setNotice({ kind: "ok", text }), []),
    fail: useCallback((text: string) => setNotice({ kind: "error", text }), []),
    clear: useCallback(() => setNotice(null), []),
  };
}
export type NoticeApi = ReturnType<typeof useNotice>;

export function Notice({ api, only }: { api: NoticeApi; only?: "error" }) {
  if (!api.notice || (only && api.notice.kind !== only)) return null;
  const error = api.notice.kind === "error";
  return (
    <div className={error ? "error-banner" : "success-banner"} role={error ? "alert" : "status"} data-testid={error ? "notice-error" : "notice-ok"}>
      {error ? <CircleAlert size={16} /> : <Check size={16} />} <span>{api.notice.text}</span>
      <button onClick={api.clear} aria-label="Dismiss"><X size={15} /></button>
    </div>
  );
}

/** Runs a backend action, refreshes every list, and reports the result in plain words. */
export function useRun<T, R = unknown>(fn: (input: T) => Promise<R>, api: NoticeApi) {
  const queryClient = useQueryClient();
  const mutation = useMutation({ mutationFn: fn });
  return {
    pending: mutation.isPending,
    run: (input: T, done: string | ((result: R) => string), after?: () => void) =>
      mutation.mutate(input, {
        onSuccess: (result) => {
          api.ok(typeof done === "string" ? done : done(result));
          queryClient.invalidateQueries({ queryKey: ["portfolio"] });
          queryClient.invalidateQueries({ queryKey: ["team"] });
          after?.();
        },
        onError: (error) => {
          api.fail(friendlyError(error.message));
          queryClient.invalidateQueries({ queryKey: ["portfolio"] });
        },
      }),
  };
}

export function useRoles() {
  const me = useQuery(meQuery);
  const roles = me.data?.roles ?? [];
  return { me: me.data, roles, can: (action: Permission) => allowed(roles, action) };
}

export function Modal({ title, eyebrow, onClose, children, api }: { title: string; eyebrow: string; onClose: () => void; children: ReactNode; api?: NoticeApi }) {
  const ref = useDialog(onClose);
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={ref} className="modal-card animate-rise" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog" data-testid="button-close-dialog"><X size={18} /></button>
        </div>
        {api && <div className="modal-notice"><Notice api={api} only="error" /></div>}
        {children}
      </section>
    </div>
  );
}

/** The person whose clients a payment list is limited to, when the rule limits them; otherwise nobody. */
export function useOnlyMine(): string | undefined {
  const { me, roles } = useRoles();
  const limited = useRule("assigned_only") && has("assignments") && !["admin", "manager", "accountant"].some((r) => roles.includes(r));
  return limited ? me?.userId : undefined;
}
/** Whether this person may record a payment for a client. Officers and collectors may need to be assigned to the client. */
export function useCollect() {
  const { can, me, roles } = useRoles();
  const limited = useRule("assigned_only") && has("assignments") && !["admin", "manager", "accountant"].some((r) => roles.includes(r));
  return (l: { officerId: string | null; collectorId: string | null; status: string }) => can("recordPayment") && (l.status === "active" || l.status === "overdue") && (!limited || l.officerId === me?.userId || l.collectorId === me?.userId);
}

/** Kept for longer on purpose, so their age is not worth a notice. */
const steadyKeys = new Set(["products", "settings", "directory", "branches"]);
/** Asks for the latest figures on the page, and says how old they are once they are more than a minute old. */
export function RefreshButton() {
  const queryClient = useQueryClient(), key = isUpfund() ? "original" : "portfolio", busy = useIsFetching({ queryKey: [key] }) > 0;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20_000); return () => clearInterval(t); }, []);
  const oldest = Math.min(...queryClient.getQueryCache().findAll({ queryKey: [key], type: "active" }).filter((q) => q.state.data !== undefined && !steadyKeys.has(String(q.queryKey[1]))).map((q) => q.state.dataUpdatedAt));
  const minutes = Number.isFinite(oldest) ? Math.floor((now - oldest) / 60_000) : 0;
  return <>{minutes >= 1 && !busy && <span className="stale-note" role="status" data-testid="stale-note">Updated {minutes} min ago</span>}<button type="button" className="icon-button refresh-button" aria-label="Refresh" title="Refresh" disabled={busy} onClick={() => void queryClient.invalidateQueries({ queryKey: [key] })} data-testid="button-refresh"><RefreshCw size={16} className={busy ? "spin" : ""} /></button></>;
}

/** `record` keeps the title on phones, where a page's own name is already in the top bar but a client's is not. */
export function PageIntro({ title, action, record }: { title: string; action?: ReactNode; record?: boolean }) {
  return <div className={`page-intro animate-rise ${record ? "page-intro-record" : ""}`}><div><h2 className="display-title">{title}</h2></div><div className="page-actions">{action}<RefreshButton /></div></div>;
}

export interface StatItem { label: string; value: ReactNode; sub?: string; tone?: "danger" | "warning" | "success" | "info"; to?: LinkProps["to"]; testId?: string }
/** The one number card: a label, a figure and an optional line under it. A card with a destination is a link. */
export function StatRow({ items }: { items: StatItem[] }) {
  return (
    <div className="stat-row">
      {items.map((s) => {
        const body = <><span>{s.label}</span><b>{s.value}</b>{s.sub && <small>{s.sub}</small>}</>;
        const className = `stat ${s.tone ? `stat-${s.tone}` : ""}`;
        return s.to ? <Link key={s.label} to={s.to} className={className} data-testid={s.testId}>{body}</Link> : <div key={s.label} className={className} data-testid={s.testId}>{body}</div>;
      })}
    </div>
  );
}

/** An on/off switch. */
export function Switch({ on, onChange, label, disabled, testId }: { on: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean; testId?: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={`toggle ${on ? "toggle-on" : ""}`} onClick={() => onChange(!on)} data-testid={testId}><span /></button>;
}

// Light or dark appearance, remembered on this device.
const themeKey = "upfund-theme";
const themeEvent = "upfund-theme-change";
function subscribeTheme(notify: () => void) {
  window.addEventListener(themeEvent, notify);
  window.addEventListener("storage", notify);
  return () => { window.removeEventListener(themeEvent, notify); window.removeEventListener("storage", notify); };
}
export function useTheme() {
  const dark = useSyncExternalStore(subscribeTheme, () => document.documentElement.classList.contains("dark"), () => false);
  const setDark = useCallback((next: boolean) => {
    document.documentElement.classList.toggle("dark", next);
    try { localStorage.setItem(themeKey, next ? "dark" : "light"); } catch { /* storage unavailable: the choice lasts for this visit */ }
    window.dispatchEvent(new Event(themeEvent));
  }, []);
  return { dark, setDark };
}

/** Whether an on/off lending rule is switched on. Counts as on until the rules have loaded, so buttons never appear early. */
export function useRule(key: string): boolean {
  const settings = useQuery(settingsQuery);
  const found = settings.data?.find((s) => s.key === key);
  return found ? found.value === true : true;
}

/** Shared look for charts so they read in light and dark. */
export const chartStyle = {
  grid: "hsl(var(--border))",
  tick: { fill: "hsl(var(--muted-foreground))", fontSize: 12 },
  tooltip: { background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, color: "hsl(var(--foreground))", fontSize: 13 },
  cursor: { fill: "hsl(var(--muted))" },
} as const;

/** A small form asking for a reason before a sensitive action. */
export function ReasonModal({ title, eyebrow, label, confirm, pending, api, onClose, onSubmit, optional = false }: {
  title: string; eyebrow: string; label: string; confirm: string; pending: boolean; api: NoticeApi; onClose: () => void; onSubmit: (reason: string) => void; optional?: boolean;
}) {
  const [reason, setReason] = useState("");
  return (
    <Modal title={title} eyebrow={eyebrow} onClose={onClose} api={api}>
      <form className="modal-form" onSubmit={(e) => { e.preventDefault(); onSubmit(reason.trim()); }}>
        <Field label={label}><textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} required={!optional} minLength={optional ? 0 : 3} data-testid="input-reason" /></Field>
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="button button-primary" disabled={pending || (!optional && reason.trim().length < 3)} data-testid="button-confirm-reason">{confirm}</button>
        </div>
      </form>
    </Modal>
  );
}
