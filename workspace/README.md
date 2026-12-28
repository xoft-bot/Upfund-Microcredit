# The redesigned Upfund workspace

New staff screens on Upfund's own Worker, API, database, business rules and accounts. Everything is inside this folder; outside it, only the root `vitest.config.ts` changed, so the root test run leaves this folder to its own runner. No migration, Worker, API, wrangler or original-client file is changed.

- Written against `c879be5b7c4bf8f065239140746281863d02b478`
- Screens → addresses: [API-MAPPING.md](integration/API-MAPPING.md) · Rules to know before launch: [FINANCIAL-DIFFERENCES.md](integration/FINANCIAL-DIFFERENCES.md) · Optional additions: [BACKEND-REQUIREMENTS.md](integration/BACKEND-REQUIREMENTS.md)
- Merging this folder does not put the workspace online: the ordinary build and deploy never include it. Going online is the separate Release step below.

## How it fits
The workspace is built as plain files into `client/dist/upfund/` of this repository. The same Worker then serves the original app at `/`, the API at `/api`, and this workspace at `/upfund/`. The original app stays available, and is still the place for saving collections on a phone without a connection.

| Part | Where |
|---|---|
| Sign-in (Firebase email and Google, per person) | `src/lib/api/upfund/identity.ts` |
| Where it may open and which address it may ask | `src/lib/api/upfund/config.ts` |
| Requests, one token renewal, messages | `src/lib/api/upfund/transport.ts` |
| Operations and reply checks | `src/lib/api/upfund/{native,adapter,schemas}.ts` |
| Screens | `src/components/workspace/original-*.tsx` |
| Build for the original Worker | `integration/original-host/` |
| Original backend on your machine | `integration/local-original/` |

The build replaces the demo and Lovable Cloud code with a module that refuses, and fails if any of it gets in.

## Run it on your machine
Needs Node 22+, bun, and the original with its packages installed. Nothing here can reach a live service: the sign-in is Google's emulator with a `demo-` project, and the database lives in memory. Commands start in `workspace/`.

```sh
# The original's lock file and its pnpm settings disagree, so a frozen install is refused; this one must not be committed.
(cd .. && npx pnpm@10.26.1 install --no-frozen-lockfile --ignore-scripts && git restore pnpm-lock.yaml pnpm-workspace.yaml)
bun install --frozen-lockfile --ignore-scripts
(cd integration/local-original && npm install --ignore-scripts --no-package-lock)

# 1. sign-in emulator, in its own terminal
node ../node_modules/firebase-tools/lib/bin/firebase.js emulators:start --config integration/local-original/firebase.json --only auth --project demo-upfund
# 2. the original app and this workspace, in this order: the first build empties the folder
(cd .. && VITE_FIREBASE_MODE=mock node node_modules/vite/bin/vite.js build --config client/vite.config.ts)
bunx vite build --config integration/original-host/vite.config.ts --mode local-check
# 3. the original backend, with nine invented staff
ROTATE_ADDRESS=1 integration/local-original/run.sh          # http://127.0.0.1:3100/upfund/
```
Sign in as `local-admin`, `local-manager`, `local-officer`, `local-collector`, `local-accountant` … `@example.test`, password `local-check-only`. Each start is empty again.

**The demo** is separate and uses no backend: `bun run dev`, then http://localhost:8080/trial. Every record is invented and stays in the browser tab. It is never part of the Upfund build.

**Checks**, all of them, with the servers above stopped (needs Python 3 with Playwright and Chromium):
```sh
integration/check.sh /tmp/upfund-check        # writes summary.txt, one log per check, and pictures
```
Expected at `c879be5`: every line `PASS` except `original`, where 280 of 281 pass. The one failure (days overdue in the collector report) is the original's own and happens without this work. `identity` needs internet access for Google's sign-in script, though accounts stay in the local emulator; everything else also passes with no network at all.

Not covered: two people acting on one record at the same moment (the in-memory database has one connection), the live project, and real phones.

## What the demo is and is not
`src/routes`, `src/lib/api/trial` and the other `src/components/workspace` screens are the demo. `src/lib/api/cloud.ts` and `src/integrations` are its optional online sign-in, inactive here because no address or key is included; without them the demo opens straight on invented records. The demo has its own illustrative calculations. They are never used for, or built into, the real workspace: `integration/original-host/vite.config.ts` stops the build if one gets in.

## Release (not done; needs separate approval)
Before:
1. Fill in `integration/original-host/.env.release` from `env.release.example`: the six public Firebase web values the original client already uses, and the exact `https://` address. A missing or different address keeps the workspace shut.
2. In the original's Firebase project: turn on the Google provider, and add the address under authorised domains. Until then set `VITE_UPFUND_GOOGLE_SIGN_IN=false`. The original's source has email sign-in only. Keep "one account per email address" on, so Google opens the person's existing account. Try it with one staff account first: Firebase can drop the password of an account whose email was never verified when Google is first used with it.
3. Confirm the live database is at migration 032, has an allocation policy and four capital pools per branch, and has a restorable backup. This workspace needs no migration.
4. Settle the points marked in bold in FINANCIAL-DIFFERENCES.md.

Build and rehearse, from the repository root at the approved commit:
```sh
npx pnpm@10.26.1 run build:cloudflare:production
(cd workspace && bunx vite build --config integration/original-host/vite.config.ts --mode release)
npx wrangler@4 deploy --dry-run       # packages everything, sends nothing
```
Order matters: the original's build empties `client/dist` first. Deploying is the original's own `wrangler deploy`, by its owner.

After: sign in once per role; compare Overview, one loan and the ledger with the original app side by side; take and reverse no real payment as a test.

Undo: build and deploy the original without the second build. `/upfund/` disappears; no record needs undoing.
