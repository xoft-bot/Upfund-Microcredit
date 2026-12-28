import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { resolveHost, setSignedInConnection, upfundConnection, connectionUrl } from "@/lib/api/upfund/config";
import { createIdentity, signInProblem, type IdentityProvider, type SignedInUser } from "@/lib/api/upfund/identity";
import { UpfundTransport } from "@/lib/api/upfund/transport";
import { readClientCsv } from "@/lib/api/upfund/client-csv";
import { keyFor, nextLoanStatus, originalAllowed } from "@/components/workspace/original-forms";
import { sectionsFor } from "@/components/workspace/original-workspace";
import { fromOriginalAddress } from "@/components/workspace/original-parts";

const firebase = { VITE_FIREBASE_API_KEY: "k", VITE_FIREBASE_AUTH_DOMAIN: "d", VITE_FIREBASE_PROJECT_ID: "example-live", VITE_FIREBASE_STORAGE_BUCKET: "b", VITE_FIREBASE_MESSAGING_SENDER_ID: "1", VITE_FIREBASE_APP_ID: "a" };
const release = { ...firebase, VITE_UPFUND_HOST: "true", VITE_UPFUND_APP_ORIGINS: "https://upfund.example" };
const local = { ...firebase, VITE_UPFUND_HOST: "true", VITE_FIREBASE_PROJECT_ID: "demo-upfund", VITE_FIREBASE_AUTH_EMULATOR_URL: "http://127.0.0.1:9099" };
const at = (address: string) => { const u = new URL(address); return { origin: u.origin, hostname: u.hostname, protocol: u.protocol }; };
const here = at("https://upfund.example"), machine = at("http://127.0.0.1:3100");

describe("where the real workspace may open", () => {
  it("stays off unless the build turns it on", () => expect(resolveHost(firebase, here)).toEqual({ status: "off" }));
  it("opens at the configured address, asking only that address", () => expect(resolveHost(release, here)).toMatchObject({ status: "ready", apiOrigin: "https://upfund.example", emulator: null }));
  it.each([
    ["another address", release, at("https://upfund.example.evil.test")],
    ["a wildcard list", { ...release, VITE_UPFUND_APP_ORIGINS: "https://*.example" }, here],
    ["plain http", { ...release, VITE_UPFUND_APP_ORIGINS: "http://upfund.example" }, at("http://upfund.example")],
    ["an API that is not listed", { ...release, VITE_API_BASE_URL: "https://api.elsewhere.test" }, here],
    ["an API with a path", { ...release, VITE_API_BASE_URL: "https://upfund.example/api" }, here],
    ["missing sign-in settings", { ...release, VITE_FIREBASE_API_KEY: "" }, here],
    ["the emulator on a published page", { ...release, VITE_FIREBASE_AUTH_EMULATOR_URL: "http://127.0.0.1:9099" }, here],
    ["the live sign-in project on this machine", { ...local, VITE_FIREBASE_PROJECT_ID: "example-live" }, machine],
    ["a live API from this machine", { ...local, VITE_API_BASE_URL: "https://upfund.example" }, machine],
    ["this machine without the emulator", { ...local, VITE_FIREBASE_AUTH_EMULATOR_URL: "" }, machine],
  ])("refuses %s", (_name, env, page) => expect(resolveHost(env, page).status).toBe("invalid"));
  it("offers the demo only at a path on this same site", () => {
    expect(resolveHost({ ...release, VITE_UPFUND_DEMO_PATH: "/demo/" }, here)).toMatchObject({ demoUrl: "/demo/" });
    expect(resolveHost({ ...release, VITE_UPFUND_DEMO_PATH: "//elsewhere.example" }, here)).toMatchObject({ demoUrl: null });
  });
  it("sends overdue totals only to the exact summary address, and never from this machine", () => {
    const at = "https://summary.example/api/public/overdue-summary";
    expect(resolveHost({ ...release, VITE_UPFUND_SUMMARY_URL: at }, here)).toMatchObject({ summaryUrl: at });
    for (const bad of ["http://summary.example/api/public/overdue-summary", "https://summary.example/elsewhere", `${at}?x=1`, ""]) expect(resolveHost({ ...release, VITE_UPFUND_SUMMARY_URL: bad }, here)).toMatchObject({ summaryUrl: null });
    expect(resolveHost({ ...local, VITE_UPFUND_SUMMARY_URL: at }, machine)).toMatchObject({ summaryUrl: null });
  });
  it("allows this machine with the emulator and a demo project", () => expect(resolveHost(local, machine).status).toBe("ready"));
  it("a verified connection still cannot be pointed elsewhere", () => expect(() => connectionUrl({ baseUrl: "https://other.example/", trustedOrigin: "https://upfund.example", getToken: async () => null })).toThrow());
});

function people() {
  let tell: (u: SignedInUser | null) => void = () => undefined, minted = 0;
  const provider: IdentityProvider = { watch: (l) => { tell = l; return () => undefined; }, token: vi.fn(async () => `token-${++minted}`), email: async () => undefined, google: async () => undefined, signOut: vi.fn(async () => tell(null)) };
  const cleared = vi.fn(), identity = createIdentity(provider, "https://upfund.example", cleared);
  return { identity, provider, cleared, become: (uid: string | null) => tell(uid ? { uid, email: `${uid}@example.test`, name: uid } : null) };
}
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(status === 200 ? { ok: true, data } : { ok: false, error: { code: "UNAUTHENTICATED" } }), { status });
const take = (fetcher: typeof fetch) => { const c = (() => { const s = current; if (!s) throw new Error("signed out"); return s; })(); return new UpfundTransport(c, fetcher); };
let current: Parameters<typeof setSignedInConnection>[0] = null;
vi.mock("@/lib/api/upfund/config", async (original) => { const real = await original<typeof import("@/lib/api/upfund/config")>(); return { ...real, setSignedInConnection: (c: typeof current) => { current = c; real.setSignedInConnection(c); } }; });
afterEach(() => { current = null; });

describe("one person's records never reach the next", () => {
  it("empties what was read and aborts what is loading when the person changes", async () => {
    const p = people(); p.become("ruth");
    let seen: AbortSignal | undefined;
    const waiting = take((async (_u: unknown, init?: RequestInit) => new Promise((_r, fail) => { seen = init?.signal ?? undefined; seen?.addEventListener("abort", () => fail(new DOMException("x", "AbortError"))); })) as typeof fetch).request("/api/v1/clients", z.unknown());
    await vi.waitFor(() => expect(seen).toBeDefined());
    p.become("moses");
    await expect(waiting).rejects.toMatchObject({ name: "AbortError" }); expect(seen?.aborted).toBe(true); expect(p.cleared).toHaveBeenCalledOnce();
    expect(p.identity.state()).toMatchObject({ status: "signed-in", user: { uid: "moses" }, epoch: 2 });
  });
  it("drops a reply that lands after the change, even if the request could not be stopped", async () => {
    const p = people(); p.become("ruth"); let land: (r: Response) => void = () => undefined;
    const late = take((() => new Promise<Response>((r) => { land = r; })) as typeof fetch).request("/api/v1/clients", z.unknown());
    await vi.waitFor(() => expect(p.provider.token).toHaveBeenCalled()); await Promise.resolve(); p.become(null); land(reply({ secret: "ruth" }));
    await expect(late).rejects.toMatchObject({ name: "AbortError" });
  });
  it("gives the previous person's connection no token of the next person", async () => { const p = people(); p.become("ruth"); const old = current; p.become("moses"); expect(await old?.getToken()).toBeNull(); expect(await current?.getToken()).toBe("token-1"); });
  it("a fresh token for the same person changes nothing on screen", () => { const p = people(); p.become("ruth"); const before = p.identity.state(); p.become("ruth"); expect(p.identity.state()).toBe(before); expect(p.cleared).not.toHaveBeenCalled(); });
  it("signing out clears first, then ends the session, and leaves nothing to call", async () => { const p = people(); p.become("ruth"); await p.identity.signOut(); expect(p.cleared).toHaveBeenCalled(); expect(current).toBeNull(); expect(p.identity.state()).toEqual({ status: "signed-out", notice: null }); expect(() => upfundConnection()).toThrow(); });
});
describe("a token that is no longer accepted", () => {
  it("is renewed once and the request repeated", async () => {
    const p = people(); p.become("ruth"); const sent: string[] = [];
    const data = await take((async (_u: unknown, init?: RequestInit) => { sent.push(new Headers(init?.headers).get("authorization") ?? ""); return sent.length === 1 ? reply(null, 401) : reply(7); }) as typeof fetch).request("/api/v1/clients", z.number());
    expect(data).toBe(7); expect(sent).toEqual(["Bearer token-1", "Bearer token-2"]); expect(p.identity.state().status).toBe("signed-in");
  });
  it("ends the session when the renewed one is refused too", async () => {
    const p = people(); p.become("ruth");
    await expect(take((async () => reply(null, 401)) as typeof fetch).request("/api/v1/clients", z.unknown())).rejects.toBeDefined();
    expect(p.provider.token).toHaveBeenCalledTimes(2); expect(p.identity.state()).toEqual({ status: "signed-out", notice: "Your session ended. Sign in again." });
  });
});
describe("rules carried over from the original", () => {
  it("closing the Google window is not an error; an unknown code is", () => { expect(signInProblem({ code: "auth/popup-closed-by-user" })).toBeNull(); expect(signInProblem({ code: "auth/x" })).toMatch(/failed/); });
  it("shows each role only the screens the original serves it", () => {
    expect(sectionsFor(["staff", "collector"])).toEqual(["overview", "loans", "collections", "reports", "settings"]);
    expect(sectionsFor(["marketing"])).toEqual(["overview", "products", "settings"]);
    expect(sectionsFor(["staff", "accountant"])).not.toContain("clients"); expect(sectionsFor(["staff", "officer"])).not.toContain("payouts");
  });
  it("a permission alone does not open an action for another role", () => { expect(originalAllowed("reversePayment", ["officer"], [])).toBe(false); expect(originalAllowed("reversePayment", ["accountant"], [])).toBe(true); expect(originalAllowed("disburse", ["manager"], [])).toBe(false); });
  it("pays a loan out under the original's own key, so the two apps cannot both pay it", () => expect(keyFor("disburse", { loanId: "L1" })).toBe("disburse-L1"));
  it("offers no way out of a completed loan, and only two from a default", () => { expect(nextLoanStatus["completed"]).toBeUndefined(); expect(nextLoanStatus["defaulted"]).toEqual(["written_off", "active"]); });
  it("opens the original's own links on the matching screen, and nothing else", () => { expect(fromOriginalAddress("/loans/record/L1")).toEqual({ section: "loans", id: "L1" }); expect(fromOriginalAddress("/applications/in_review")).toEqual({ section: "applications", queue: "in_review" }); expect(fromOriginalAddress("https://evil.test/kyc")).toBeNull(); });
  it("reads a client file with quoted commas and refuses a wrong heading or a short row", () => { expect(readClientCsv('\uFEFFexternalRef,displayName\r\nA1,"Doe, ""Jo"""\r\n')).toEqual([{ rowNumber: 2, externalRef: "A1", displayName: 'Doe, "Jo"' }]); expect(() => readClientCsv("name,ref\na,b")).toThrow(); expect(() => readClientCsv("externalRef,displayName\nA1")).toThrow(/Row 2/); });
});
