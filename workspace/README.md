# The redesigned Upfund workspace

New staff screens on Upfund's own Worker, API, database, business rules and accounts. The root build now also builds this workspace after the original client. Someone who is not signed in at `/` is sent here, so Upfund has one sign-in screen.

- Written against `c879be5b7c4bf8f065239140746281863d02b478`
- Screens → addresses: [API-MAPPING.md](integration/API-MAPPING.md) · Rules to know before launch: [FINANCIAL-DIFFERENCES.md](integration/FINANCIAL-DIFFERENCES.md) · Optional additions: [BACKEND-REQUIREMENTS.md](integration/BACKEND-REQUIREMENTS.md)
- The build includes the workspace under `client/dist/upfund/`. Publishing remains a separate release action.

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

The build replaces the demo and Lovable Cloud code with a module that refuses, and fails if any of it gets in. The demo is a second build, `integration/demo-host/`, served at `/demo/`.

## Run it on your machine
Use Node 20.19+ or 22.12+, bun, and the original with its packages installed. The local test database lives in memory. Commands start in `workspace/`.

```sh
# Install the original repository's locked dependencies.
(cd .. && npx pnpm@10.26.1 install --frozen-lockfile --ignore-scripts)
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

**The demo** is separate and uses no backend: `bun run dev`, then http://localhost:8080/trial. Every record is invented and stays in the browser tab. It is never part of the `/upfund/` build.

**Checks**, all of them, with the servers above stopped (needs Python 3 with Playwright and Chromium):
```sh
integration/check.sh /tmp/upfund-check        # writes summary.txt, one log per check, and pictures
```
Expected: every line `PASS` except `original` on a machine set to UTC, where one of the original's tests fails: `collector-reporting.integration.test.ts` expects 4 days overdue, the answer a machine set to Kampala time gives. 3 is right (10 days late less 7 days' grace); see `dayString` in `collector-reporting.ts`. `identity` needs internet access for Google's sign-in script, though accounts stay in the local emulator; everything else also passes with no network at all.

Not covered: two people acting on one record at the same moment (the in-memory database has one connection), the live project, and real phones.

## What the demo is and is not
`src/routes`, `src/lib/api/trial` and the other `src/components/workspace` screens are the demo. `src/lib/api/cloud.ts` and `src/integrations` are its optional online sign-in, inactive here because no address or key is included; without them the demo opens straight on invented records. The demo has its own illustrative calculations. They are never used for, or built into, the real workspace: `integration/original-host/vite.config.ts` stops the build if one gets in.

## Release (not done; needs separate approval)
Before:
1. The sign-in settings and address come from `wrangler.jsonc` and `scripts/release-env.mjs`; nothing needs filling in. A different address goes in `VITE_UPFUND_APP_ORIGINS`. The build stops if the pages and the Worker would use different Firebase projects.
2. In the original's Firebase project: the Google provider is on, but `upfund.microcredit.workers.dev` is not under Authentication → Settings → Authorised domains (checked 28 December 2026). Add it. Until then set `VITE_UPFUND_GOOGLE_SIGN_IN=false`. The original's source has email sign-in only. Keep "one account per email address" on, so Google opens the person's existing account. Try it with one staff account first: Firebase can drop the password of an account whose email was never verified when Google is first used with it.
3. Confirm the live database is at migration 033, has an allocation policy and four capital pools per branch, and has a restorable backup.
4. Settle the points marked in bold in FINANCIAL-DIFFERENCES.md.

Build and rehearse from the repository root at the approved commit. Install the workspace dependencies first. The root production build makes the original app, the workspace and the demo, in that order.
```sh
npx pnpm@10.26.1 run build:cloudflare:production
npx wrangler@4 deploy --dry-run       # packages everything, sends nothing
```
Order matters: the original's build empties `client/dist` first. Deploying is the original's own `wrangler deploy`, by its owner.

After: sign in once per role; compare Overview, one loan and the ledger with the original app side by side; take and reverse no real payment as a test.

Undo: roll the Worker back to its previous version. No record needs undoing.
