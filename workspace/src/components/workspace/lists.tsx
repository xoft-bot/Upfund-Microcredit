// Searching, paging and choosing from long lists, shared by every screen.
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouter, useRouterState, useSearch } from "@tanstack/react-router";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, ChevronsUpDown, Loader2, Search, X } from "lucide-react";
import { pageQuery, readAll, type ListName, type ListQuery, type ListRows } from "@/lib/workspace";
import { ExportButton, Skeleton } from "./ui";

/** What a list screen keeps in the page address, so it survives a reload and the Back button. */
export interface ListSearch { tab?: string | undefined; q?: string | undefined; status?: string | undefined; product?: string | undefined; method?: string | undefined; from?: string | undefined; to?: string | undefined; page?: number | undefined }
const searchKeys = ["tab", "q", "status", "product", "method", "from", "to"] as const;
export function readListSearch(raw: Record<string, unknown>): ListSearch {
  const out: ListSearch = {};
  for (const k of searchKeys) { const v = raw[k]; if ((typeof v === "string" || typeof v === "number") && String(v) !== "") out[k] = String(v); }
  const page = Number(raw["page"]);
  if (Number.isInteger(page) && page > 1) out.page = page;
  return out;
}
export function useListState() {
  const search = useSearch({ strict: false }) as ListSearch, navigate = useNavigate();
  const set = useCallback((next: ListSearch) => {
    void navigate({ to: ".", replace: true, resetScroll: "page" in next, search: ((prev: Record<string, unknown>) => readListSearch({ ...prev, page: undefined, ...next })) as never });
  }, [navigate]);
  return { search, set, page: search.page ?? 1 };
}

/** One screenful of a list from the gateway, with the page number kept in the address. */
export function usePage<K extends ListName>(name: K, query: Omit<ListQuery, "limit" | "offset">, size = 25) {
  const { page, set } = useListState();
  const result = useQuery({ ...pageQuery(name, { ...query, limit: size, offset: (page - 1) * size }), placeholderData: keepPreviousData });
  const total = result.data?.total ?? 0, pages = Math.max(1, Math.ceil(total / size)), at = Math.min(page, pages);
  useEffect(() => { if (result.data && !result.isPlaceholderData && page > pages) set({ page: pages }); }, [result.data, result.isPlaceholderData, page, pages, set]);
  const pager = total > size ? (
    <nav className="pager" aria-label="Pages">
      <span role="status">{(at - 1) * size + 1}–{Math.min(at * size, total)} of {total.toLocaleString("en-UG")}</span>
      <button type="button" className="icon-button" aria-label="Previous page" disabled={at <= 1} onClick={() => set({ page: at - 1 })} data-testid="page-previous"><ChevronLeft size={17} /></button>
      <button type="button" className="icon-button" aria-label="Next page" disabled={at >= pages} onClick={() => set({ page: at + 1 })} data-testid="page-next"><ChevronRight size={17} /></button>
    </nav>
  ) : null;
  // The shape Loadable expects: the rows alone, with the query's own loading and error state.
  const rows = { ...result, data: result.data?.rows } as unknown as { isError: boolean; isLoading: boolean; data: ListRows[K][] | undefined; refetch: () => unknown };
  return { result, rows, total, counts: result.data?.counts, amount: result.data ? result.data.amount : null, pager, searching: result.isPlaceholderData && result.isFetching };
}
/** One record from a list, kept up to date while a drawer shows it. */
export function useOne<K extends ListName>(name: K, id: string | null) {
  return useQuery({ ...pageQuery(name, { id: id ?? "", limit: 1 }), enabled: id !== null }).data?.rows[0];
}
/** Exports everything that matches the search, not only the rows on screen. */
export function ExportAll<K extends ListName>({ list, query, name, head, row, disabled }: { list: K; query: Omit<ListQuery, "limit" | "offset">; name: string; head: string[]; row: (r: ListRows[K]) => (string | number | null | undefined)[]; disabled?: boolean | undefined }) {
  const client = useQueryClient();
  return <ExportButton name={name} head={head} disabled={disabled} rows={async (progress) => (await readAll(client, list, query, progress)).map(row)} />;
}

/** A search box that waits for a pause in typing, with a clear button. Escape clears it too. */
export function SearchField({ label, placeholder, value, onSearch, busy, testId }: { label: string; placeholder: string; value: string; onSearch: (q: string) => void; busy?: boolean | undefined; testId?: string | undefined }) {
  const [text, setText] = useState(value), sent = useRef(value), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), box = useRef<HTMLInputElement>(null);
  useEffect(() => { if (value !== sent.current) { sent.current = value; setText(value); } }, [value]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const change = (next: string, wait = 250) => { setText(next); clearTimeout(timer.current); timer.current = setTimeout(() => { sent.current = next.trim(); onSearch(next.trim()); }, wait); };
  return (
    <div className="search-field">
      {busy ? <Loader2 size={17} className="spin" aria-hidden /> : <Search size={17} aria-hidden />}
      <input ref={box} type="search" aria-label={label} placeholder={placeholder} value={text} autoComplete="off" enterKeyHint="search" onChange={(e) => change(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") change(text, 0); if (e.key === "Escape" && text) { e.nativeEvent.stopImmediatePropagation(); change("", 0); } }} data-testid={testId} />
      {text && <button type="button" className="search-clear" aria-label="Clear search" onClick={() => { change("", 0); box.current?.focus(); }}><X size={15} /></button>}
    </div>
  );
}

export interface PickOption { id: string; label: string; sub?: string }
interface PickerProps {
  label: string; placeholder: string; value: string; onChange: (id: string, option: PickOption | null) => void; testId?: string | undefined; required?: boolean | undefined; disabled?: boolean | undefined;
  /** Text for the option already chosen, when it came from outside this list. */
  chosen?: string | undefined; hideLabel?: boolean | undefined; empty?: string | undefined;
  /** Either a short list held on the screen, or a search the gateway answers. */
  options?: PickOption[]; search?: (q: string) => { queryKey: readonly unknown[]; queryFn?: unknown };
  toOption?: (row: never) => PickOption;
}
/** A dropdown you can type in. Arrow keys move, Enter chooses, Escape closes only the list. */
export function Picker({ label, placeholder, value, onChange, testId, required, disabled, chosen, hideLabel, empty = "Nothing matches. Try another name or number.", options, search, toOption }: PickerProps) {
  const id = useId(), box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false), [text, setText] = useState(""), [asked, setAsked] = useState(""), [at, setAt] = useState(0), [picked, setPicked] = useState<PickOption | null>(null);
  useEffect(() => { const t = setTimeout(() => setAsked(text.trim()), text ? 250 : 0); return () => clearTimeout(t); }, [text]);
  const remote = useQuery({ ...((search?.(asked) ?? { queryKey: ["picker-local"], queryFn: () => null }) as ReturnType<typeof pageQuery>), enabled: Boolean(search) && open, placeholderData: keepPreviousData });
  const words = text.trim().toLowerCase().split(/\s+/);
  const found: PickOption[] = options ? options.filter((o) => words.every((w) => `${o.label} ${o.sub ?? ""}`.toLowerCase().includes(w))).slice(0, 60) : ((remote.data?.rows ?? []) as never[]).map((r) => toOption!(r));
  const total = options ? found.length : remote.data?.total ?? 0;
  const waiting = Boolean(search) && (remote.isLoading || remote.isPlaceholderData || asked !== text.trim());
  const name = options?.find((o) => o.id === value)?.label ?? (picked?.id === value ? picked.label : undefined) ?? chosen ?? "";
  const close = () => { setOpen(false); setText(""); setAt(0); };
  const show = () => { if (!disabled && !open) { setOpen(true); setAt(0); } };
  const choose = (o: PickOption) => { setPicked(o); onChange(o.id, o); close(); };
  useEffect(() => { list.current?.children[at]?.scrollIntoView({ block: "nearest" }); }, [at, open]);
  useEffect(() => { if (!open) return; const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) close(); }; document.addEventListener("pointerdown", out); return () => document.removeEventListener("pointerdown", out); }, [open]);
  return (
    <div className="picker" ref={box} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) close(); }}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "field-name"}>{label}{required && <i aria-hidden> *</i>}</label>
      <div className="picker-box">
        <input ref={input} id={id} role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list" aria-activedescendant={open && found[at] ? `${id}-${at}` : undefined} aria-required={required} autoComplete="off" disabled={disabled}
          placeholder={name || placeholder} value={open ? text : name} data-testid={testId} data-value={value}
          onClick={show} onChange={(e) => { setText(open ? e.target.value : e.target.value.replace(name, "")); setAt(0); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); if (!open) show(); else setAt((i) => Math.min(found.length - 1, i + 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setAt((i) => Math.max(0, i - 1)); }
            else if (e.key === "Home" && open) { e.preventDefault(); setAt(0); } else if (e.key === "End" && open) { e.preventDefault(); setAt(found.length - 1); }
            else if (e.key === "Enter" && open) { e.preventDefault(); const o = found[at]; if (o && !waiting) choose(o); }
            else if (e.key === "Escape" && open) { e.preventDefault(); e.nativeEvent.stopImmediatePropagation(); close(); }
          }} />
        {waiting && open ? <Loader2 size={16} className="spin" aria-hidden /> : value && !disabled ? <button type="button" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => { setPicked(null); onChange("", null); close(); input.current?.focus(); }}><X size={15} /></button> : <ChevronsUpDown size={15} aria-hidden />}
      </div>
      {open && <div className="picker-pop">
        <ul ref={list} role="listbox" id={`${id}-list`} aria-label={label}>
          {found.map((o, i) => <li key={o.id} id={`${id}-${i}`} role="option" aria-selected={o.id === value} className={i === at ? "picker-at" : ""} onPointerMove={() => setAt(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(o)}><span><strong>{o.label}</strong>{o.sub && <small>{o.sub}</small>}</span>{o.id === value && <Check size={15} />}</li>)}
        </ul>
        {!found.length && <p role="status">{waiting ? "Searching…" : remote.isError ? "This could not be loaded. Check the connection and type again." : empty}</p>}
        {total > found.length && found.length > 0 && <p>{found.length} of {total.toLocaleString("en-UG")} shown. Type to narrow it down.</p>}
      </div>}
    </div>
  );
}
type Ready = Omit<PickerProps, "options" | "search" | "toOption">;
export function ClientPicker({ filter, ...rest }: Ready & { filter?: Partial<ListQuery> }) {
  return <Picker {...rest} search={(q) => pageQuery("clients", { ...filter, q, limit: 20 })} toOption={(c: ListRows["clients"]) => ({ id: c.id, label: `${c.displayName} · ${c.externalRef}`, sub: [c.phone, c.location].filter(Boolean).join(" · ") })} />;
}
export function LoanPicker({ filter, ...rest }: Ready & { filter?: Partial<ListQuery> }) {
  return <Picker {...rest} search={(q) => pageQuery("loans", { sort: "due", ...filter, q, limit: 20 })} toOption={(l: ListRows["loans"]) => ({ id: l.id, label: `${l.clientName} · ${l.ref}`, sub: `UGX ${l.totalOutstanding.toLocaleString("en-UG")} owed · ${l.productName}${l.status === "overdue" ? ` · ${l.daysOverdue} days overdue` : ""}` })} />;
}

// ---------------------------------------------------------------- Going back to a list as it was left
const trail: string[] = [];
/** Remembers where each step of this visit was, so a record's back link can return to the list with its filters and scroll position. */
export function useTrail() {
  const at = useRouterState({ select: (s) => ({ path: s.location.pathname, index: (s.location.state as { __TSR_index?: number }).__TSR_index ?? 0 }), structuralSharing: true });
  useEffect(() => { trail[at.index] = at.path; }, [at.path, at.index]);
}
export function BackLink({ to, label }: { to: "/clients" | "/loans" | "/applications"; label: string }) {
  const router = useRouter();
  return <Link to={to} className="text-link" onClick={(e) => {
    const now = (router.state.location.state as { __TSR_index?: number }).__TSR_index ?? 0, from = trail.slice(0, now).lastIndexOf(to);
    if (from < 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); router.history.go(from - now);
  }}><ArrowLeft size={14} /> {label}</Link>;
}

/** Number cards while their figures load. */
export function StatSkeleton({ count, failed }: { count: number; failed?: boolean }): ReactNode {
  return failed ? null : <div className="stat-row" aria-hidden>{Array.from({ length: count }, (_, i) => <div className="stat" key={i}><Skeleton className="h-3 w-20" /><Skeleton className="mt-1 h-7 w-24" /></div>)}</div>;
}
