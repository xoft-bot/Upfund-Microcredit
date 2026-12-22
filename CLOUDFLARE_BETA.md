# Upfund Cloudflare deployment

## Current deployment

- The production Worker is named `upfund` in `wrangler.jsonc` and is deployed at `https://upfund.microrcredit.workers.dev` (the account-level `workers.dev` suffix currently contains the spelling `microrcredit`). The Worker name controls the first label; the account suffix is a separate Cloudflare setting.
- The old `upfund-microcredit-beta` Worker remains available as a rollback.
- The same Worker serves the PWA static assets and API. The API uses a Worker-native router to run the existing route handlers; Fastify's runtime router cannot run in the Cloudflare Worker runtime.
- Firebase Authentication is the sign-in provider. The Worker validates Firebase ID tokens and resolves the Firebase UID to an active user row in PostgreSQL.
- PostgreSQL is connected through Cloudflare Hyperdrive. D1 is not used.
- The Worker `/health` handler and three-day Cron Trigger run `SELECT 1` through Hyperdrive. The health endpoint returned HTTP 200 with the database connected.

## Database and admin setup

- The Supabase project is `hpwzlichqpugkjjtaprn`; Hyperdrive is configured in `wrangler.jsonc`. Migrations through 030 are applied and recorded.
- Starter loan products use a 10% monthly rate (120% annual equivalent) and seven grace days. Admins can edit monthly rate, installments, repayment cycle, grace days, and PAR windows. New loans snapshot grace days; existing schedules are not recalculated. Product-setting routes restrict edits to admins.
- Seven unique-password Firebase test accounts (admin, manager, officer, collector, accountant, marketing, and client) are mapped to the `users` table. Each signed in against the live Worker and resolved to its matching role. The separate personal admin identity still needs its UID checked if it must sign in. Credentials remain in the ignored local file; do not print or commit it. Do not use the older shared-password seeder.
- Direct local PostgreSQL access to this Supabase project resolves to IPv6 only, and this workspace has no IPv6 route. For local scripts, `.env.beta` can instead use the project's exact Session pooler connection string from the Supabase Connect dialog; migration and test-account setup preflights validate its pooler username against the beta project ref. Cloudflare Hyperdrive continues using the direct connection already configured in its own dashboard binding.
- Firebase sign-in and hosted role-level flows are not yet confirmed. Unauthenticated API requests should return 401.

## Offline behavior

- The PWA has an IndexedDB queue for field collection/payment records with idempotency keys and retry/conflict states.
- The agreed workflow also allows officers to save client and loan-application drafts offline. Approval, disbursement, and reconciliation decisions stay online-only. Automated queue tests pass, but signed-in role-level offline sync and conflict handling still need hosted-device verification.
- The server remains authoritative for identity, active status, role, branch/client scope, accounting, and conflict resolution. A queued money operation is not complete until the server confirms its durable commit.

## Verified and remaining

- Production Worker deployment succeeded with Wrangler 4.177.0 and includes the admin-only monthly-rate/grace settings.
- Earlier verification reported 182 passed and 72 skipped. On 2026-12-23 the full suite passed all 254 tests, including PostgreSQL integration cases against local PostgreSQL 17.12. The production build and lint passed, and the ledger/reporting fixes were deployed to production Worker version `c2b620aa-3645-4fb8-b902-5367d2c2b8d1`.
- Hosted test-account sign-ins and role resolution were verified. Admin policy GET returned 10% monthly and 7 grace days; a manager policy PATCH returned 403. A saved admin policy edit and offline synchronization have not yet been verified in a real device session.
- No Render service or DNS record was changed; no custom domain is configured.

### Deployment and release checks (2026-12-22)

- Production build, Wrangler dry-run, and live Worker deployment passed. Wrangler first needed permission to read the complete workspace; the deploy script now uses the direct production build and Wrangler 4.177.0.
- User reports creating the Firebase account for `pedsonle@gmail.com`, but its UID has not yet been confirmed as linked to `public.users`. Do not run the old shared-password demo seeder.
- Direct PostgreSQL preflight fails because the project host is IPv6-only and this workspace has no IPv6 route. The Supabase connector is available but not connected in this chat. Either connect that app here or put the exact Session pooler URL into the ignored local `.env.beta` file to continue without exposing the DB password.
- The multi-role test-account script has not been run; its Firebase Admin credentials and a hosted role-level test session are still needed.
- Full local suite: 254 passed, 0 skipped on local PostgreSQL. Hosted financial workflows, offline client/application draft behavior, real offline-device sessions, and representative load tests have not been run.

## Shorter address

The Worker has already been renamed to `upfund`, which shortens the Worker part of its `workers.dev` address. To get `https://upfund.microcredit.workers.dev`, the Cloudflare account's `workers.dev` subdomain must also be `microcredit`; that account-level value is currently `microrcredit`. This is separate from the custom domain the user wants to use later, such as `upfundmicrocredit.com` or a shorter available alternative.
