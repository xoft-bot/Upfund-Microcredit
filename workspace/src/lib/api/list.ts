// One set of rules for searching, filtering, sorting and paging a list. The trial adapter uses it in place of a server;
// the gateway uses it for an adapter that can only hand over whole lists.
import type { Application, Client, ListName, ListQuery, ListRows, Loan, Page, Payment } from "./contract";

const digits = (t: string) => t.replace(/\D/g, "");
/** 0772…, +256 772… and 772… are the same number. */
const phoneCore = (t: string) => digits(t).replace(/^(256|0)/, "");
const dayOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala" }).format(new Date(iso));

/** Every word typed must be found somewhere. A run of three or more digits may also be part of a phone number. */
export function matches(q: string | undefined, text: string, phone?: string | null): boolean {
  const typed = (q ?? "").trim().toLowerCase();
  if (!typed) return true;
  const hay = text.toLowerCase();
  if (typed.split(/\s+/).every((word) => hay.includes(word))) return true;
  return /^[+\d\s-]+$/.test(typed) && phoneCore(typed).length >= 3 && phoneCore(phone ?? "").includes(phoneCore(typed));
}

const count = <T>(rows: readonly T[], test: (row: T) => boolean) => rows.reduce((n, r) => n + (test(r) ? 1 : 0), 0);
const loanStates: Record<string, readonly Loan["status"][]> = { open: ["active", "overdue"], closed: ["completed", "written_off"] };
const applicationStates: Record<string, readonly Application["status"][]> = { pending: ["draft", "submitted", "under_review"], waiting: ["submitted", "under_review"] };
const rank = { overdue: 0, active: 1, completed: 2, written_off: 3 } as const;

export interface ListSource { clients?: Client[]; loans?: Loan[]; applications?: Application[]; payments?: Payment[] }
/** The lists a page of `name` is worked out from. */
export function sourcesFor(name: ListName, q: ListQuery): (keyof ListSource)[] {
  if (name === "clients") return ["clients", "loans"];
  if (name === "loans") return digits(q.q ?? "").length >= 3 ? ["loans", "clients"] : ["loans"];
  return q.clientId && name === "payments" ? ["payments", "loans"] : [name];
}

function pick(name: ListName, src: ListSource, q: ListQuery): { rows: unknown[]; counts: Record<string, number>; amount: number } {
  if (name === "clients") {
    const all = src.clients ?? [], loans = src.loans ?? [], owing = (states: readonly string[]) => new Set(loans.filter((l) => states.includes(l.status)).map((l) => l.clientId)).size;
    const rows = all.filter((c) => (!q.id || c.id === q.id) && (!q.status || (q.status === "unverified" ? c.kycStatus !== "verified" : c.kycStatus === q.status)) && matches(q.q, `${c.displayName} ${c.externalRef} ${c.location}`, c.phone));
    const paying = owing(["active", "overdue"]), behind = owing(["overdue"]);
    return { rows, amount: 0, counts: { all: all.length, verified: count(all, (c) => c.kycStatus === "verified"), submitted: count(all, (c) => c.kycStatus === "submitted"), pending: count(all, (c) => c.kycStatus === "pending"), rejected: count(all, (c) => c.kycStatus === "rejected"), behind, onTime: paying - behind, noCollector: count(all, (c) => !c.collectorId) } };
  }
  if (name === "loans") {
    const all = src.loans ?? [], phones = new Map((src.clients ?? []).map((c) => [c.id, c.phone]));
    const states = q.status ? loanStates[q.status] ?? [q.status] : null;
    const rows = all.filter((l) => (!q.id || l.id === q.id) && (!states || (states as readonly string[]).includes(l.status)) && (!q.product || l.productName === q.product) && (!q.clientId || l.clientId === q.clientId)
      && (!q.assignedTo || l.officerId === q.assignedTo || l.collectorId === q.assignedTo) && (!q.dueBy || (l.nextDueOn !== null && l.nextDueOn <= q.dueBy)) && (!q.minDays || l.daysOverdue >= q.minDays) && (!q.maxDays || l.daysOverdue <= q.maxDays) && matches(q.q, `${l.clientName} ${l.ref}`, phones.get(l.clientId)));
    if (q.sort === "due") rows.sort((a, b) => rank[a.status] - rank[b.status] || (a.nextDueOn ?? "").localeCompare(b.nextDueOn ?? "") || a.id.localeCompare(b.id));
    if (q.sort === "owed") rows.sort((a, b) => b.totalOutstanding - a.totalOutstanding || a.id.localeCompare(b.id));
    return { rows, amount: rows.reduce((s, l) => s + l.totalOutstanding, 0), counts: { all: all.length, overdue: count(all, (l) => l.status === "overdue") } };
  }
  if (name === "applications") {
    const all = src.applications ?? [], states = q.status ? applicationStates[q.status] ?? [q.status] : null;
    const rows = all.filter((a) => (!q.id || a.id === q.id) && (!states || (states as readonly string[]).includes(a.status)) && (!q.clientId || a.clientId === q.clientId) && matches(q.q, `${a.clientName} ${a.ref} ${a.productName}`));
    return { rows, amount: rows.reduce((s, a) => s + a.requestedAmount, 0), counts: { all: all.length } };
  }
  const all = src.payments ?? [], own = q.clientId ? new Set((src.loans ?? []).filter((l) => l.clientId === q.clientId).map((l) => l.id)) : null;
  const rows = all.filter((p) => (!q.id || p.id === q.id) && (!q.status || p.status === q.status) && (!q.method || p.method === q.method) && (!own || own.has(p.loanId)) && (!q.uncounted || (p.status === "posted" && !p.reconciliationId && p.method !== "credit"))
    && (!q.from || dayOf(p.recordedAt) >= q.from) && (!q.to || dayOf(p.recordedAt) <= q.to) && matches(q.q, `${p.ref} ${p.clientName} ${p.loanRef}`));
  return { rows, amount: rows.reduce((s, p) => s + (p.status === "posted" && p.method !== "credit" ? p.amount : 0), 0), counts: { all: all.length } };
}

export function pageOf<K extends ListName>(name: K, src: ListSource, q: ListQuery): Page<ListRows[K]> {
  const { rows, counts, amount } = pick(name, src, q), from = q.offset ?? 0;
  return { rows: rows.slice(from, from + q.limit) as ListRows[K][], total: rows.length, amount, counts };
}
