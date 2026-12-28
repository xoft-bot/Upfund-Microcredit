// Runs the original Upfund Worker API on this machine, unmodified, for checks with invented people and money.
//  - Router and business rules: <original>/cloudflare/workerRoutes.ts and <original>/server/src/** exactly as committed.
//  - Database: an in-process throwaway copy built from the original's own migrations (see pg-embedded.mjs).
//  - Sign-in: the Firebase Auth emulator with a "demo-" project, which cannot reach a live Firebase project.
//  - Pages: <original>/client/dist, served as the Worker's ASSETS binding serves it, so the new workspace is checked where it will live.
import { createServer } from "node:http";
import { appendFileSync, createReadStream, existsSync, statSync, writeFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const source = process.env.UPFUND_SOURCE, port = Number(process.env.PORT ?? 3100), emulator = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "";
if (!source) throw new Error("Set UPFUND_SOURCE to your checkout of the original repository.");
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(emulator)) throw new Error("FIREBASE_AUTH_EMULATOR_HOST must be a loopback address.");
if (!process.env.UPFUND_EMBEDDED_IMAGE) throw new Error("Set UPFUND_EMBEDDED_IMAGE to the file made by image.mjs.");
for (const name of ["DATABASE_POOLER_URL", "PGURI", "FIREBASE_CLIENT_EMAIL", "FIREBASE_PRIVATE_KEY", "GOOGLE_APPLICATION_CREDENTIALS"]) delete process.env[name];
// An address nothing listens on: the embedded database never reads it, and the original's own configuration check needs one.
Object.assign(process.env, { DATABASE_URL: "postgresql://embedded@127.0.0.1:1/embedded", CLOUDFLARE_WORKER: "true", APP_ENV: "local-check", FIREBASE_PROJECT_ID: "demo-upfund", CORS_ORIGINS: process.env.CORS_ORIGINS ?? "" });

const load = (path) => import(pathToFileURL(join(source, path)).href);
const { buildWorkerRoutes } = await load("cloudflare/workerRoutes.ts");
const { runWithDatabasePool, withTransaction } = await load("server/src/db.ts");
const { seedDatabase } = await load("server/src/db/seed.ts");
const { Pool, embedded } = await import("./pg-embedded.mjs");
const admin = createRequire(`${source}/package.json`)("firebase-admin");
const auth = admin.initializeApp({ projectId: "demo-upfund" }).auth();
const router = buildWorkerRoutes({ tokenVerifier: (token) => auth.verifyIdToken(token, true) });
const pool = new Pool();
// CHECK_LOG: a file listing every address the original offers, then every one the checks used.
if (process.env.CHECK_LOG) writeFileSync(process.env.CHECK_LOG, router.routes.map((r) => `ROUTE ${r.method} ${r.path}\n`).join(""));

// ------------------------------------------------------------------ invented staff, and nothing else
const people = (await import("./people.mjs")).default;
await runWithDatabasePool(pool, () => seedDatabase(people.input, withTransaction, undefined));
// The original has no screen or endpoint that creates an allocation policy or the four branch pools, and a batch cannot post
// without them. Its own tests insert them directly; so does this. The even split is invented and is not a proposed policy.
await pool.query("INSERT INTO allocation_policies (version, credit_loss_bps, operating_bps, collection_bps, growth_bps, effective_from) VALUES ('example-policy', 2500, 2500, 2500, 2500, now())");
await pool.query("INSERT INTO capital_pools (branch_id, pool_type, balance) SELECT b.id, t::pool_type, 0 FROM branches b, unnest(ARRAY['credit_loss_reserve','operating_reserve','collection','growth']) t");
const base = `http://${emulator}/identitytoolkit.googleapis.com/v1/projects/demo-upfund`;
const owner = { Authorization: "Bearer owner", "Content-Type": "application/json" };
await fetch(`http://${emulator}/emulator/v1/projects/demo-upfund/accounts`, { method: "DELETE", headers: owner });
for (const p of people.accounts) {
  const r = await fetch(`${base}/accounts`, { method: "POST", headers: owner, body: JSON.stringify({ localId: p.uid, email: p.email, password: people.password, displayName: p.name, emailVerified: true }) });
  if (!r.ok) throw new Error(`Could not create ${p.email}: ${await r.text()}`);
}

// ------------------------------------------------------------------ requests
const kinds = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json", ".woff2": "font/woff2" };
const assets = join(source, "client/dist");
// The original allows 60 requests a minute from one address. A scripted check is quicker than a person, so it can be given
// a new address every 55 requests (ROTATE_ADDRESS=1). Leave it off to see the real limit.
let served = 0, rotate = process.env.ROTATE_ADDRESS === "1";
const address = () => (rotate ? `10.9.${Math.floor(served / 55 / 250)}.${1 + (Math.floor(served++ / 55) % 250)}` : "10.9.9.9");
const fault = { next: null };

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    // Only for checks: makes the next matching write fail before it arrives, or lose its reply after it was saved.
    if (url.pathname === "/__check/fault" && req.method === "POST") { fault.next = { path: url.searchParams.get("path"), kind: url.searchParams.get("kind") }; res.writeHead(204).end(); return; }
    if (url.pathname === "/__check/real-limit" && req.method === "POST") { rotate = false; res.writeHead(204).end(); return; }
    if (url.pathname === "/__check/sql" && req.method === "POST") {
      const chunks = []; for await (const c of req) chunks.push(c);
      const r = await (await embedded()).query(Buffer.concat(chunks).toString());
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(r.rows, (_k, v) => (typeof v === "bigint" ? Number(v) : v))); return;
    }
    if (url.pathname.startsWith("/api") || url.pathname === "/health") {
      const chunks = []; for await (const c of req) chunks.push(c);
      const headers = new Headers(Object.entries(req.headers).filter(([, v]) => typeof v === "string"));
      headers.set("cf-connecting-ip", address());
      const request = new Request(url, { method: req.method, headers, ...(["GET", "HEAD"].includes(req.method) || !chunks.length ? {} : { body: Buffer.concat(chunks) }) });
      const hit = fault.next && req.method !== "GET" && req.method !== "OPTIONS" && url.pathname.includes(fault.next.path) ? fault.next : null;
      if (hit) fault.next = null;
      // A reply that starts and then stops. (Closing at once is not enough: Chrome quietly sends the request again.)
      const cut = () => { res.writeHead(200, { "content-type": "application/json", "content-length": "900" }); res.write('{"ok":'); setTimeout(() => req.socket.destroy(), 50); };
      if (hit?.kind === "before") { cut(); return; }
      const reply = await runWithDatabasePool(pool, () => router.fetch(request));
      if (process.env.CHECK_LOG) appendFileSync(process.env.CHECK_LOG, `${req.method} ${url.pathname} ${reply.status}\n`);
      if (hit?.kind === "after") { cut(); return; }
      res.writeHead(reply.status, Object.fromEntries(reply.headers)).end(Buffer.from(await reply.arrayBuffer())); return;
    }
    const path = normalize(url.pathname).replace(/^(\.\.[/\\])+/, "");
    let file = join(assets, path);
    if (existsSync(file) && statSync(file).isDirectory()) {
      // Cloudflare's "auto-trailing-slash": a folder with an index page is served at its address with a slash.
      if (!url.pathname.endsWith("/")) { res.writeHead(307, { location: `${url.pathname}/${url.search}` }).end(); return; }
      file = join(file, "index.html");
    }
    if (!existsSync(file)) file = join(assets, "index.html"); // not_found_handling: single-page-application
    if (!existsSync(file)) { res.writeHead(404).end("No pages built"); return; }
    res.writeHead(200, { "content-type": kinds[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    createReadStream(file).pipe(res);
  } catch (error) { console.error(error); res.writeHead(500).end(); }
}).listen(port, "127.0.0.1", () => console.log(`Original Upfund (local check) on http://127.0.0.1:${port} · sign-in emulator ${emulator}`));
