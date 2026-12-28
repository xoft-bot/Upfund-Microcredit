// The trial adapter: the engine behind an imitation of a network, with switches a reviewer can use to rehearse things going wrong.
import { ApiError, toApiError, type WorkspaceApi } from "../contract";
import { session } from "../mode";
import { stateVersion, TrialEngine, type EngineApi, type TrialState } from "./engine";
import { buildTrial } from "./fixtures";

export type NextFault = "none" | "fail" | "lost-reply" | "duplicate" | "conflict" | "busy" | "session";
export interface TrialControls { speed: "normal" | "slow"; reads: "ok" | "fail"; next: NextFault; offline: boolean; actorId: string; note: string | null }

const store = "upfund-trial-state", sizeStore = "upfund-trial-size";
/** How many further clients the large book adds. */
export const largeBook = 2000;
type Call = keyof EngineApi | "page";
const reads = new Set<Call>(["page", "me", "summary", "products", "clients", "applications", "loans", "payments", "calendar", "reconciliations", "notifications", "audit", "journal", "finance", "settings",
  "reversalRequests", "parTrend", "scorecard", "allocationExample", "directory", "statement", "activity", "overdueText", "team", "branches", "clientRecord", "applicationRecord", "loanRecord", "receipt", "quote", "corrections", "bank", "financials", "messages", "jobs"]);

function load(): TrialEngine {
  try {
    if (window.sessionStorage.getItem(sizeStore)) return buildTrial(Date.now(), largeBook);
    const saved = window.sessionStorage.getItem(store);
    if (saved) { const state = JSON.parse(saved) as TrialState; if (state.version === stateVersion) return new TrialEngine(state); }
  } catch { /* unreadable or blocked storage: start again from the example records */ }
  return buildTrial(Date.now());
}

export function createTrial(engine: TrialEngine, options: { delay?: number; persist?: boolean; large?: boolean } = {}) {
  const delay = options.delay ?? 140, persist = options.persist ?? false;
  let ended = false, large = options.large ?? false;
  let calls: number[] = [];
  let controls: TrialControls = { speed: "normal", reads: "ok", next: "none", offline: false, actorId: engine.state.actorId, note: null };
  const listeners = new Set<() => void>();
  const update = (next: Partial<TrialControls>) => { controls = { ...controls, ...next }; listeners.forEach((l) => l()); };
  const save = () => { if (!persist || large) return; try { window.sessionStorage.setItem(store, JSON.stringify(engine.state)); } catch { /* storage full or blocked: records last until the page reloads */ } };

  /** Another member of staff really makes a competing change first, so the refusal that follows is the genuine one. */
  function competing(name: keyof EngineApi, input: Record<string, unknown>) {
    const me = engine.state.actorId, others = engine.state.staff.filter((s) => s.id !== me && s.roles.length > 1);
    const requestKey = `colleague-${crypto.randomUUID()}`;
    for (const other of others) {
      engine.state.actorId = other.id;
      try {
        if (name === "moveApplication") engine.moveApplication(input["from"] === "draft" ? { id: String(input["id"]), from: "draft", to: "submitted" } : { id: String(input["id"]), from: input["from"] as "submitted", to: "declined", reason: "Decided by a colleague a moment earlier" });
        else if (name === "decideKyc") engine.decideKyc({ clientId: String(input["clientId"]), approve: true, note: "" });
        else if (name === "decideReconciliation") engine.decideReconciliation({ id: String(input["id"]), approve: true, note: "Checked by a colleague" });
        else if (name === "payOut") engine.payOut({ applicationId: String(input["applicationId"]), method: "cash", reference: "Paid by a colleague", requestKey });
        else if (name === "reversePayment") engine.reversePayment({ paymentId: String(input["paymentId"]), reason: "Reversed by a colleague", requestKey });
        else if (name === "recordPayment") engine.recordPayment({ loanId: String(input["loanId"]), amount: 1000, method: "cash", requestKey });
        else break;
        engine.state.actorId = me;
        if (name === "recordPayment") throw new ApiError("STALE_STATE", "A colleague recorded UGX 1,000 on this loan a moment ago. The new balance is shown; check it and try again.");
        return;
      } catch (error) {
        engine.state.actorId = me;
        if (name === "recordPayment" && error instanceof ApiError && error.code === "STALE_STATE") throw error;
      }
    }
    throw new ApiError("STALE_STATE", "A colleague changed this a moment ago. The latest version is shown; check it and try again.");
  }

  async function request(name: Call, args: unknown[]): Promise<unknown> {
    const now = Date.now(); calls = [...calls.filter((t) => now - t < 60_000), now];
    const isRead = reads.has(name), signal = args.at(-1) instanceof AbortSignal ? (args.pop() as AbortSignal) : null, run = () => (engine[name] as (...a: unknown[]) => unknown).apply(engine, args);
    const wait = controls.speed === "slow" ? 2500 : delay;
    if (wait) await new Promise((done) => setTimeout(done, wait));
    if (signal?.aborted) throw new DOMException("No longer needed", "AbortError");
    if (controls.offline) throw new ApiError("NETWORK", "You are offline. Nothing was sent.");
    if (ended) throw new ApiError("UNAUTHENTICATED", "Your session has ended. Sign in again to continue.");
    if (isRead) { if (controls.reads === "fail") throw new ApiError("NETWORK", "The connection was lost. Check it and try again."); return structuredClone(run()); }
    const fault = controls.next;
    if (fault !== "none") update({ next: "none", note: null });
    if (fault === "fail") throw new ApiError("NETWORK", "The connection was lost before this was sent. Nothing was saved; try again.");
    if (fault === "busy") throw new ApiError("RATE_LIMITED", "Too many requests in the last minute. Wait a moment and try again.");
    if (fault === "session") { ended = true; throw new ApiError("UNAUTHENTICATED", "Your session has ended. Sign in again to continue."); }
    try {
      if (fault === "conflict") competing(name as keyof EngineApi, (args[0] ?? {}) as Record<string, unknown>);
      const result = run();
      if (fault === "duplicate") {
        let second: string;
        try { const again = run(); second = JSON.stringify(again) === JSON.stringify(result) ? "The request arrived twice and was carried out once." : "The request arrived twice."; } catch (error) { second = `The request arrived twice; the second was refused: ${toApiError(error).message}`; }
        update({ note: second });
      }
      if (fault === "lost-reply") throw new ApiError("TIMEOUT", "No reply came back, so this may or may not have been saved. Try again: a repeat of the same request is never posted twice.");
      return structuredClone(result);
    } finally { save(); }
  }
  const api = new Proxy({ kind: "trial" } as WorkspaceApi, {
    get: (target, name: string) => (name === "kind" ? "trial" : name in TrialEngine.prototype ? (...args: unknown[]) => request(name as Call, args) : Reflect.get(target, name)),
  });
  return {
    api, engine,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    controls: () => controls,
    set: (next: Partial<Omit<TrialControls, "actorId">>) => update(next),
    people: () => engine.state.staff.map((s) => ({ id: s.id, name: s.name, roles: s.roles, branch: engine.state.branches.find((b) => b.id === s.branchId)?.name ?? "All branches" })),
    /** Act as another example person. In trial data only: a real person's identity always comes from their sign-in. */
    actAs: (id: string) => { if (engine.state.staff.some((s) => s.id === id)) { engine.state.actorId = id; engine.state.branchScope = null; ended = false; save(); update({ actorId: id }); } },
    resume: () => { ended = false; session.set(false); },
    reset: () => { engine.state = buildTrial(Date.now(), large ? largeBook : 0).state; ended = false; save(); update({ speed: "normal", reads: "ok", next: "none", offline: false, note: null, actorId: engine.state.actorId }); },
    large: () => large,
    /** Swaps in a book with thousands of further invented clients, or back to the small one. The large book is too big to keep, so a reload rebuilds it. */
    setLarge: (on: boolean) => {
      const actor = engine.state.actorId;
      large = on;
      if (persist) try { if (on) { window.sessionStorage.setItem(sizeStore, "1"); window.sessionStorage.removeItem(store); } else window.sessionStorage.removeItem(sizeStore); } catch { /* storage blocked: the choice lasts until the page reloads */ }
      engine.state = buildTrial(Date.now(), on ? largeBook : 0).state; engine.state.actorId = actor; save(); update({ note: null });
    },
    callsLastMinute: () => calls.filter((t) => Date.now() - t < 60_000).length,
  };
}
export type Trial = ReturnType<typeof createTrial>;

let current: Trial | null = null;
export const trial = (): Trial => {
  if (!current) { let large = false; try { large = Boolean(window.sessionStorage.getItem(sizeStore)); } catch { /* storage blocked */ } current = createTrial(load(), { persist: true, large }); }
  return current;
};
export const trialApi: WorkspaceApi = new Proxy({} as WorkspaceApi, { get: (_t, name) => Reflect.get(trial().api, name) });
