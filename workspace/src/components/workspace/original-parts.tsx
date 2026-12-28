// Pieces shared by the real workspace's screens. They show what original Upfund returns and never work out an amount themselves.
import type { ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, CircleAlert, RefreshCw } from "lucide-react";
import { originalApi, toApiError, type Me } from "@/lib/workspace";
import type { OriginalApi } from "@/lib/api/upfund/native";
import { originalAllowed, originalForms, type OriginalAction } from "./original-forms";
import { dateLabel, ExportButton, money, ShapeSkeleton, StatusPill, TableWrap, timeLabel, type Shape } from "./ui";

export type Row = Record<string, unknown>;
export interface OriginalSearch { section?: string; id?: string; q?: string; page?: number; queue?: string; tab?: string; from?: string; to?: string; asOf?: string; product?: string; entityType?: string; entityId?: string }
const textKeys = ["section", "id", "q", "queue", "tab", "from", "to", "asOf", "product", "entityType", "entityId"] as const;
/** Everything a screen shows is in its address, so a reload, a bookmark or the Back button returns to the same place. */
export function readOriginalSearch(raw: Record<string, unknown>): OriginalSearch {
  const out: OriginalSearch = {};
  for (const key of textKeys) { const v = raw[key]; if ((typeof v === "string" || typeof v === "number") && String(v) !== "") out[key] = String(v); }
  const page = Number(raw["page"]);
  if (Number.isInteger(page) && page > 1) out.page = page;
  return out;
}
export function useOriginalSearch() {
  const search = useSearch({ strict: false }) as OriginalSearch, navigate = useNavigate();
  const set = (next: { [K in keyof OriginalSearch]?: OriginalSearch[K] | undefined }) => void navigate({ to: "/upfund", replace: true, resetScroll: false, search: readOriginalSearch({ ...search, page: undefined, ...next }) });
  return { search, set, page: search.page ?? 1 };
}

export type OpenForm = (action: OriginalAction, initial?: Record<string, string>) => void;
export interface ScreenProps { me: Me; open: OpenForm }
export const roleIs = (me: Me, ...roles: string[]) => roles.some((r) => me.roles.includes(r));
export function Action({ action, me, open, initial = {}, label, primary, small }: ScreenProps & { action: OriginalAction; initial?: Record<string, string>; label?: string; primary?: boolean; small?: boolean }) {
  if (!originalAllowed(action, me.roles, me.permissions ?? [])) return null;
  return <button type="button" className={`button ${primary ? "button-primary" : "button-outline"} ${small ? "button-small" : ""}`} onClick={() => open(action, initial)}>{label ?? originalForms[action].title}</button>;
}

export function useOriginal<T>(key: readonly unknown[], work: (api: OriginalApi) => Promise<T>, enabled = true, fresh = false) {
  // Upfund allows 60 requests a minute from one office, so nothing repeats by itself and an answer is kept for 15 seconds.
  return useQuery({ queryKey: ["original", ...key], queryFn: async () => work(await originalApi()), retry: false, staleTime: fresh ? 0 : 15_000, refetchOnWindowFocus: false, enabled, placeholderData: keepPreviousData });
}
interface Asked<T> { isPending: boolean; isError: boolean; error: unknown; data: T | undefined; refetch: () => unknown }
export function State<T>({ query, shape = "table", rows = 4, children }: { query: Asked<T>; shape?: Shape; rows?: number; children: (data: T) => ReactNode }) {
  const failed = query.isError && (
    <div className="state-panel state-error" role="alert"><CircleAlert size={20} /><div><strong>{query.data === undefined ? "This could not be loaded." : "These figures may be out of date."}</strong><span>{toApiError(query.error).message}</span></div>
      <button type="button" className="button button-ghost" onClick={() => query.refetch()}><RefreshCw size={15} /> Retry</button></div>
  );
  if (query.data !== undefined) return <>{failed}{children(query.data)}</>;
  return failed || <ShapeSkeleton shape={shape} rows={rows} />;
}

// ---------------------------------------------------------------- Values, as returned
const amounts = /(?:Amount|Principal|Interest|Penalty|Charge|Due|Paid|Debits|Credits|Balance|Activity|Total|Collections|Recovery|Liability|Delta|Value|ToDate)$|^(?:amount|variance|principalDue|realizedInterest|realizedPenalty|realizedRevenue)$/;
const notAmounts = new Set(["dueOn", "oldestDueOn"]);
const moments = new Set(["createdAt", "submittedAt", "reviewedAt", "capturedAt", "syncedAt", "postedAt", "auditAt", "closedAt", "readAt"]);
const days = new Set(["dueOn", "oldestDueOn", "date", "dateFrom", "dateTo", "effectiveFrom", "effectiveTo", "collectionDate", "valuationDate"]);
const states = new Set(["status", "fromState", "toState", "syncStatus", "loanStatus"]);
export const isAmount = (key: string) => amounts.test(key) && !notAmounts.has(key);
/** A figure exactly as sent, whether it came as a number or as text. Anything else is not a figure. */
export function amount(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
}
export const text = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value) : "");
export const words = (value: string) => { const v = value.replaceAll("_", " ").replaceAll(".", " "); return v.charAt(0).toUpperCase() + v.slice(1); };
export const counted = (n: number, one: string) => `${n.toLocaleString("en-UG")} ${one}${n === 1 ? "" : "s"}`;
export function cell(row: Row, key: string): ReactNode {
  const v = row[key];
  if (key === "effectiveTo" && !v) return "Open";
  if (v === null || v === undefined || v === "") return <span className="muted-action">Not recorded</span>;
  if (isAmount(key)) { const n = amount(v); return n === null ? <span className="muted-action">Not provided</span> : money(n); }
  if (states.has(key)) return <StatusPill value={String(v)} />;
  if (days.has(key)) return dateLabel(String(v).slice(0, 10));
  if (moments.has(key)) return timeLabel(String(v));
  if (/(?:Percent|ratio|Efficiency)$/i.test(key)) { const n = amount(v); return n === null ? "Not provided" : `${(/percent/i.test(key) ? n : n * 100).toFixed(1).replace(/\.0$/, "")}%`; }
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "object") return <span className="muted-action">Not provided</span>;
  return /(?:Code|Reference|Ref|Name|title|reason|notes|description|rationale|policyVersion)$/i.test(key) ? String(v) : words(String(v));
}
export type Columns = readonly (readonly [key: string, label: string])[];
const late = new Set(["overdue", "defaulted"]);
export function NativeTable({ rows, columns, open, empty = "Nothing here yet.", label }: { rows: Row[]; columns: Columns; open?: (row: Row) => ReactNode; empty?: string; label?: string }) {
  if (!rows.length) return <p className="list-empty">{empty}</p>;
  return (
    <TableWrap>
      <table className="data-table" aria-label={label}>
        <thead><tr>{columns.map(([key, name]) => <th key={key} className={isAmount(key) ? "num" : undefined}>{name}</th>)}{open && <th><span className="sr-only">Actions</span></th>}</tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={text(r["id"]) || i} className={late.has(text(r["status"])) || amount(r["daysOverdue"]) ? "row-overdue" : undefined}>
            {columns.map(([key]) => <td key={key} className={isAmount(key) ? "font-data num" : "wrap"}>{cell(r, key)}</td>)}
            {open && <td>{open(r)}</td>}
          </tr>
        ))}</tbody>
      </table>
    </TableWrap>
  );
}
/** Saves exactly the rows on screen, with the figures as the original sent them. */
export function SaveRows({ name, rows, columns }: { name: string; rows: Row[]; columns: Columns }) {
  return <ExportButton name={name} disabled={!rows.length} head={columns.map(([, label]) => label)} rows={() => rows.map((r) => columns.map(([key]) => { const v = r[key]; return typeof v === "string" || typeof v === "number" ? v : typeof v === "boolean" ? (v ? "Yes" : "No") : ""; }))} />;
}
export function Section({ title, action, children, pad }: { title: string; action?: ReactNode; children: ReactNode; pad?: boolean }) {
  return <section className={`panel ${pad ? "panel-pad" : "list-card"}`}><div className={`section-head ${pad ? "" : "panel-title-pad"}`}><h2 className="panel-title">{title}</h2>{action}</div>{children}</section>;
}
export function Facts({ row, items }: { row: Row; items: Columns }) {
  return <dl className="detail-list">{items.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{cell(row, key)}</dd></div>)}</dl>;
}
export function Pager({ total, page, size, set }: { total: number; page: number; size: number; set: (page: number) => void }) {
  if (total <= size && page === 1) return null;
  return (
    <nav className="pager" aria-label="Pages">
      <span role="status">{Math.min(total, (page - 1) * size + 1)}–{Math.min(page * size, total)} of {total.toLocaleString("en-UG")}</span>
      <button type="button" className="icon-button" aria-label="Previous page" disabled={page <= 1} onClick={() => set(page - 1)}><ChevronLeft size={17} /></button>
      <button type="button" className="icon-button" aria-label="Next page" disabled={page * size >= total} onClick={() => set(page + 1)}><ChevronRight size={17} /></button>
    </nav>
  );
}
export const RecordLink = ({ section, id, children = "Open" }: { section: string; id: string; children?: ReactNode }) => <Link className="button button-small button-outline" to="/upfund" search={{ section, id }}>{children}</Link>;
export function Tabs({ tabs, value, onChange, label }: { tabs: readonly { id: string; label: string; count?: number | undefined }[]; value: string; onChange: (id: string) => void; label: string }) {
  return <div className="tab-bar" role="tablist" aria-label={label}>{tabs.map((t) => <button key={t.id} type="button" role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}>{t.label}{t.count !== undefined && <small className="tab-count"> {t.count}</small>}</button>)}</div>;
}
export function DateField({ label, value, onChange }: { label: string; value: string | undefined; onChange: (value: string | undefined) => void }) {
  return <label className="date-filter">{label}<input type="date" value={value ?? ""} onChange={(e) => onChange(e.target.value || undefined)} /></label>;
}

/** Notices and old bookmarks use the original app's addresses. Each opens the matching screen here; an unknown one opens nothing. */
export function fromOriginalAddress(href: string | null): OriginalSearch | null {
  const [path = "", query = ""] = (href ?? "").split("?"), q = new URLSearchParams(query).get("q");
  const [first = "", second, third] = path.split("/").filter(Boolean), found = q ? { q } : {};
  if (first === "applications" || first === "loans") return second === "record" && third ? { section: first, id: third } : second && second !== "new" ? { section: first, queue: second } : { section: first, ...found };
  if (first === "clients") return second && !["new", "import"].includes(second) ? { section: "clients", id: second } : { section: "clients", ...found };
  if (["kyc", "notifications", "collections", "reconciliation", "reports", "approvals"].includes(first)) return { section: first };
  return null;
}
