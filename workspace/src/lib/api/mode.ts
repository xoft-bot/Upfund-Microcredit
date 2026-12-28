// Which adapter the screens use. The choice is explicit: it is made on /trial, lasts for one browser tab, and is ignored on the published app.
import type { AdapterKind, Capability } from "./contract";
import { isUpfund } from "./upfund/config";

const key = "upfund-adapter";
const changed = "upfund-adapter-change";

/** Trial data may only be opened in development and on unpublished preview addresses, or where a build switches it on (VITE_ALLOW_TRIAL=true). */
export function trialAllowedOn(host: string, dev: boolean, flag: string | undefined): boolean {
  if (dev || flag === "true") return true;
  const h = host.toLowerCase();
  if (h === "localhost" || h === "127.0.0.1") return true;
  if (/\.lovableproject(-dev)?\.com$/.test(h)) return true;
  if (!/\.(lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(h)) return false;
  const first = h.split(".")[0] ?? "";
  return /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(first) || /^live--[0-9a-f-]{36}(?:-thr[_-][a-z0-9]+)?$/.test(first) || /^project--[0-9a-f-]{36}-dev$/.test(first);
}
/** Whether this build has the demo's own sign-in. Without it (as in the original repository) the demo opens on invented records only. */
export const demoSignIn = Boolean(import.meta.env["VITE_SUPABASE_URL"] && import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"]);
export function trialAllowed(): boolean {
  if (typeof window === "undefined") return false;
  return trialAllowedOn(window.location.hostname, import.meta.env.DEV, import.meta.env["VITE_ALLOW_TRIAL"] as string | undefined);
}
export function adapterKind(): AdapterKind {
  if (isUpfund()) return "upfund";
  if (!trialAllowed()) return "cloud";
  try { return window.sessionStorage.getItem(key) === "trial" ? "trial" : "cloud"; } catch { return "cloud"; }
}
export const isTrial = () => adapterKind() === "trial";
/** Switches adapter. The caller clears the query cache, so records from one source never appear beside the other. */
export function chooseAdapter(kind: AdapterKind): void {
  // Integration is an explicit host configuration, never a stored browser toggle.
  if (kind === "upfund" || isUpfund()) return;
  if (kind === "trial" && !trialAllowed()) return;
  if (kind === "trial") window.sessionStorage.setItem(key, "trial"); else window.sessionStorage.removeItem(key);
  window.dispatchEvent(new Event(changed));
}

const capabilities: Record<AdapterKind, readonly Capability[]> = {
  cloud: [],
  upfund: [],
  trial: ["clientRecord", "documents", "security", "risk", "quote", "branches", "assignments", "staffAdmin", "corrections", "recovery", "credit", "bank", "accounting", "messages", "jobs", "offline"],
};
export const has = (capability: Capability) => capabilities[adapterKind()].includes(capability);

// ---------------------------------------------------------------- Ended session, whichever adapter is in use
let ended = false;
const listeners = new Set<() => void>();
export const session = {
  subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  ended: () => ended,
  set: (value: boolean) => { if (ended !== value) { ended = value; listeners.forEach((l) => l()); } },
};
