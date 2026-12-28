// Payments captured without a connection. They wait on this device and are sent later with the request key made at capture,
// so sending twice never posts twice. An entry here is not a receipt until it has been accepted.
import { actions, isTrial, toApiError, type Method } from "./workspace";

export type QueueState = "saved_on_device" | "syncing" | "synced" | "failed";
export interface QueuedPayment { key: string; by: string; loanId: string; loanRef: string; clientName: string; amount: number; method: Method; at: string; state: QueueState; problem: string | null; receipt: string | null }

const name = () => `upfund-field-queue-${isTrial() ? "trial" : "live"}`;
const storage = () => (isTrial() ? window.sessionStorage : window.localStorage);
const listeners = new Set<() => void>();
let cache: { name: string; items: QueuedPayment[] } | null = null;

export function queued(): QueuedPayment[] {
  if (cache?.name === name()) return cache.items;
  let items: QueuedPayment[] = [];
  try { items = JSON.parse(storage().getItem(name()) ?? "[]") as QueuedPayment[]; } catch { /* unreadable: treat as empty */ }
  // A page closed while sending leaves an entry in doubt; it goes back to waiting and keeps its key.
  items = items.map((i) => (i.state === "syncing" ? { ...i, state: "saved_on_device" } : i));
  cache = { name: name(), items };
  return items;
}
function store(items: QueuedPayment[]) { cache = { name: name(), items }; storage().setItem(name(), JSON.stringify(items)); listeners.forEach((l) => l()); }
const patch = (key: string, next: Partial<QueuedPayment>) => store(queued().map((i) => (i.key === key ? { ...i, ...next } : i)));
export const subscribeQueue = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function capture(entry: Omit<QueuedPayment, "state" | "problem" | "receipt">) { store([{ ...entry, state: "saved_on_device", problem: null, receipt: null }, ...queued()]); }
export const discard = (key: string) => store(queued().filter((i) => i.key !== key || i.state !== "failed"));
export const clearSynced = () => store(queued().filter((i) => i.state !== "synced"));
export const clearQueue = () => store([]);

/** Sends one entry. A lost connection leaves it waiting with the same key; a refusal marks it failed and keeps it visible. */
export async function send(key: string): Promise<QueueState> {
  const item = queued().find((i) => i.key === key);
  if (!item || item.state === "syncing" || item.state === "synced") return item?.state ?? "failed";
  patch(key, { state: "syncing", problem: null });
  try {
    const result = (await actions.recordPayment({ loanId: item.loanId, amount: item.amount, method: item.method, requestKey: item.key })) as { ref?: string } | null;
    patch(key, { state: "synced", receipt: result?.ref ?? null });
    return "synced";
  } catch (error) {
    const problem = toApiError(error), waiting = ["NETWORK", "TIMEOUT", "RATE_LIMITED", "UNAUTHENTICATED"].includes(problem.code);
    patch(key, { state: waiting ? "saved_on_device" : "failed", problem: problem.message });
    return waiting ? "saved_on_device" : "failed";
  }
}
/** Sends everything waiting for this person, oldest first, and stops at the first lost connection. */
export async function sendAll(by: string) {
  const waiting = queued().filter((i) => i.by === by && i.state === "saved_on_device").reverse();
  let sent = 0, failed = 0;
  for (const i of waiting) { const state = await send(i.key); if (state === "synced") sent += 1; else if (state === "failed") failed += 1; else break; }
  return { sent, failed, left: queued().filter((i) => i.by === by && i.state === "saved_on_device").length };
}
