// How this app is joined to the original Upfund API. There are exactly two ways, and neither falls back to demo or Lovable Cloud records:
//  1. Local check: a page on this machine is handed a loopback API and a per-user token (window.__UPFUND_LOCAL__).
//  2. Original host: a build made for Upfund's own address (integration/original-host), with the original's own Firebase project.
import { ApiError } from "../contract";

export interface UpfundLocalConnection {
  baseUrl: string;
  /** The signed-in person's own token. `force` asks the identity service for a new one. Never a shared credential. */
  getToken: (force?: boolean) => Promise<string | null>;
}
export interface UpfundConnection extends UpfundLocalConnection {
  /** Present only for a verified original-host build. Requests may go to this one origin and no other. */
  trustedOrigin?: string;
  /** Aborts everything still running when the signed-in person changes. */
  signal?: () => AbortSignal;
  /** Called when the original still refuses the person after a fresh token. */
  expired?: () => void;
}
declare global { interface Window { __UPFUND_LOCAL__?: UpfundLocalConnection } }

const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
export function localApiUrl(value: string): URL {
  let url: URL;
  try { url = new URL(value); } catch { throw new ApiError("VALIDATION", "Use an explicit local Upfund API address."); }
  if (!loopback.has(url.hostname) || url.protocol !== "http:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") {
    throw new ApiError("FORBIDDEN", "This development connector only accepts a local Upfund API, without credentials in its address.");
  }
  return url;
}
/** The one address requests may go to. A connection without a verified original-host origin can only reach this machine. */
export function connectionUrl(connection: UpfundConnection): URL {
  if (connection.trustedOrigin === undefined) return localApiUrl(connection.baseUrl);
  const url = new URL(connection.baseUrl);
  if (url.origin !== connection.trustedOrigin || url.pathname !== "/" || url.username || url.password || url.search || url.hash) throw new ApiError("FORBIDDEN", "This address is not the configured Upfund API.");
  return url;
}

// ---------------------------------------------------------------- Original-host build
export interface FirebaseWebConfig { apiKey: string; authDomain: string; projectId: string; storageBucket: string; messagingSenderId: string; appId: string }
export type HostConfig =
  | { status: "off" }
  | { status: "invalid"; problem: string }
  | { status: "ready"; apiOrigin: string; firebase: FirebaseWebConfig; emulator: string | null; google: boolean; classicUrl: string | null; demoUrl: string | null; summaryUrl: string | null };
type Env = Record<string, unknown>;
const read = (env: Env, name: string) => { const v = env[name]; return typeof v === "string" ? v.trim() : ""; };

/** An exact web address without a path. Wildcards, paths and credentials are refused, so the list means what it says. */
function exactOrigin(value: string): string | null {
  try { const url = new URL(value); return !value.includes("*") && url.origin === value && !url.username ? value : null; } catch { return null; }
}
/** The one other address the workspace may ask: it writes the overdue note from totals. Unset, or anything unexpected, means no note. */
function summaryAddress(value: string): string | null {
  try { const url = new URL(value); return url.protocol === "https:" && url.pathname === "/api/public/overdue-summary" && url.href === value && !url.username && !url.search ? value : null; } catch { return null; }
}
/**
 * Decides whether this build may open the real workspace at this address.
 * A page on this machine may only use a local API and the Firebase emulator with a "demo-" project, so a check can never sign in to
 * or read from live Upfund. A published page must be on the configured address, over https, with the original's own Firebase values.
 */
export function resolveHost(env: Env, page: { origin: string; hostname: string; protocol: string }): HostConfig {
  if (read(env, "VITE_UPFUND_HOST") !== "true") return { status: "off" };
  const invalid = (problem: string): HostConfig => ({ status: "invalid", problem });
  const firebase: FirebaseWebConfig = {
    apiKey: read(env, "VITE_FIREBASE_API_KEY"), authDomain: read(env, "VITE_FIREBASE_AUTH_DOMAIN"), projectId: read(env, "VITE_FIREBASE_PROJECT_ID"),
    storageBucket: read(env, "VITE_FIREBASE_STORAGE_BUCKET"), messagingSenderId: read(env, "VITE_FIREBASE_MESSAGING_SENDER_ID"), appId: read(env, "VITE_FIREBASE_APP_ID"),
  };
  // Signing in uses these three; the other values are for Firebase products Upfund does not use here.
  const absent = (["apiKey", "authDomain", "projectId"] as const).filter((k) => !firebase[k]);
  if (absent.length) return invalid(`Upfund sign-in is not configured in this build (missing ${absent.join(", ")}).`);
  const api = read(env, "VITE_API_BASE_URL").replace(/\/+$/, "") || page.origin, apiOrigin = exactOrigin(api);
  if (!apiOrigin) return invalid("The Upfund API address must be an exact origin, without a path or wildcard.");
  const emulator = read(env, "VITE_FIREBASE_AUTH_EMULATOR_URL") || null, demoProject = firebase.projectId.startsWith("demo-");
  const google = read(env, "VITE_UPFUND_GOOGLE_SIGN_IN") !== "false";
  const path = (name: string) => { const v = read(env, name); return v.startsWith("/") && !v.startsWith("//") ? v : null; };
  const classicUrl = path("VITE_UPFUND_CLASSIC_PATH"), demoUrl = path("VITE_UPFUND_DEMO_PATH");

  if (loopback.has(page.hostname)) {
    try { localApiUrl(`${apiOrigin}/`); if (!emulator) throw new Error(); localApiUrl(`${emulator.replace(/\/+$/, "")}/`); } catch { return invalid("A page on this machine may only use a local Upfund API and the local sign-in emulator."); }
    if (!demoProject) return invalid("A page on this machine may only use a demo- sign-in project, never the live one.");
    return { status: "ready", apiOrigin, firebase, emulator: emulator.replace(/\/+$/, ""), google, classicUrl, demoUrl, summaryUrl: null };
  }
  if (emulator || demoProject) return invalid("The sign-in emulator may only be used on this machine.");
  if (page.protocol !== "https:" || !apiOrigin.startsWith("https://")) return invalid("Upfund may only be opened over https.");
  const allowed = read(env, "VITE_UPFUND_APP_ORIGINS").split(",").map((v) => exactOrigin(v.trim())).filter((v) => v !== null);
  if (!allowed.includes(page.origin)) return invalid("This address is not on the list of places Upfund may be opened from.");
  if (apiOrigin !== page.origin && !allowed.includes(apiOrigin)) return invalid("The Upfund API address is not on the configured list.");
  return { status: "ready", apiOrigin, firebase, emulator: null, google, classicUrl, demoUrl, summaryUrl: summaryAddress(read(env, "VITE_UPFUND_SUMMARY_URL")) };
}
let host: HostConfig | undefined;
export function hostConfig(): HostConfig {
  if (typeof window === "undefined") return { status: "off" };
  return host ??= resolveHost(import.meta.env as Env, window.location);
}

// ---------------------------------------------------------------- What the rest of the app asks
/** Presence selects this adapter even if configuration is invalid: never silently fall back to Cloud or trial. */
export function isUpfund(): boolean { return typeof window !== "undefined" && (window.__UPFUND_LOCAL__ !== undefined || hostConfig().status !== "off"); }
let signedIn: UpfundConnection | null = null;
/** Set by the identity layer for the person signed in now, and cleared before the next person's screens open. */
export function setSignedInConnection(connection: UpfundConnection | null): void { signedIn = connection; }
export function upfundConnection(): UpfundConnection {
  if (typeof window !== "undefined" && hostConfig().status !== "off") {
    if (!signedIn) throw new ApiError("UNAUTHENTICATED", "Sign in to Upfund to continue.");
    return signedIn;
  }
  if (typeof window === "undefined" || !loopback.has(window.location.hostname)) throw new ApiError("FORBIDDEN", "Original Upfund integration is restricted to local development.");
  const config = window.__UPFUND_LOCAL__;
  if (!config || typeof config.getToken !== "function") throw new ApiError("NOT_AVAILABLE", "The original Upfund sign-in host has not been connected.");
  localApiUrl(config.baseUrl);
  return config;
}
