# Upfund project handoff — 2026-12-23

This note supersedes older Upfund status sections in `HANDOFF.md`, `docs/AGENT-HANDOFFS.md`, and the Dec 11/22 status in the workspace-level `UPFUND_PROJECT_CONTEXT.md`. Those files contain historical details and should not be used as the current deployment record.

## Goal and approved scope

- Revive Upfund as a PWA-backed microcredit lending system for **one organisation**, with one role per user and branch-scoped staff access.
- Firebase Authentication; PostgreSQL on Supabase through Cloudflare Hyperdrive. D1 was discussed but is not the implemented database.
- Offline collections/payment capture exists. Offline client and loan-application draft editing/sync is still outstanding. Approval, disbursement, and reconciliation decisions stay online-only.
- User explicitly excluded group lending and MTN/Airtel integrations for now. Savings/deposits are also deferred pending separate product/accounting rules.
- Keep financial policy institution-configurable and admin-only where already implemented. Do not invent account mappings, tax, provisioning, or regulatory rules.
- No Render disconnection, DNS change, domain purchase, or credential exposure. Earlier user authorized deployment of the completed build; this handoff records the currently deployed artifact and remaining gaps accurately.

## Checkout and current source state

- Repository checkout: `C:\Users\DELL\Documents\Codex\2026-12-02\referenced-chatgpt-conversation-this-is-an\work\Upfund-Microcredit`
- Git branch: `main`; current `HEAD`: `e9205b6` (`fix: align shell role with authenticated identity`), pushed to `origin/main`.
- The product work, migrations 022–030, tests, deployment config, and documentation were committed together. The repository working tree was clean after commit. The deployed Worker was built from the same complete working tree immediately before that commit. No push was performed.
- Existing `HANDOFF.md` and `docs/AGENT-HANDOFFS.md` are historic and refer to old Letsgrow/Render stages. Use this document and `PRODUCT_COMPETITIVE_GAP_ASSESSMENT.md` for current scope/status.

## Production state at handoff

- Cloudflare Worker: `upfund`, URL `https://upfund.microrcredit.workers.dev` (account-level suffix spelling is `microrcredit`). No custom domain is attached.
- Current deployed Worker version: `6c461d8a-f04c-4a09-b340-2ffc6c09d1f1`, deployed from source commit `e9205b6` on 2026-12-23.
- Post-deploy `/health` returned HTTP 200 with database `up`. The production build uploaded the PWA assets, including `/sw.js`; its built SHA-256 matched `client/public/sw.js`.
- Worker config includes Hyperdrive binding ID `bd25ef5cc3d641d891d291936f23036b`, static assets, and Cron `0 0 */3 * *` (UTC schedule syntax; executes `SELECT 1` through Hyperdrive).
- Supabase project ref: `hpwzlichqpugkjjtaprn`. Migrations 001–030 are applied/recorded; local disposable DB also has 30 migration records. There were no production DB schema changes during the Dec 23 bug-fix pass.
- Firebase test-role identities were previously verified against the hosted API: admin, manager, officer, collector, accountant, marketing, and client. Test identities are not the user's personal admin account. Personal Firebase UID mapping remains to verify.
- The Supabase project was described/verified as test-only and empty of operational customer data before test-role fixtures. Reconfirm current object/data state before any DB operation. Never assume a test project can be destructively reset.

## Latest verification and code changes

- Local PostgreSQL 17.12 ran at `127.0.0.1:55432`; database `upfund_test`; created from repository migrations 001–030. It is isolated from Supabase/production.
- Full local test run: **44 test files, 254 passed, 0 failed, 0 skipped**, including database integration tests and concurrency scenarios.
- `npm run build:cloudflare:production` passed. `npm run lint` passed. `git diff --check` passed (line-ending warnings only).
- Fixed payment ledger credit account mismatch (`loan.principal` expectation/code path corrected to seeded `loan.receivable`).
- Fixed UTC calendar-date filtering across manager and accountant reporting so records close to midnight in non-UTC PostgreSQL sessions do not disappear from same-day reports.
- Collector days-overdue output subtracts the stored seven-day loan grace period; regression expectation updated accordingly.
- The current deployment includes the complete working tree at deployment time. Do not equate a successful build/test with all product capability being finished.
- The shell now derives its displayed role from the authenticated server-resolved identity, not browser storage. This source change was typechecked, linted and production-built before deployment. The full test suite did not run in the deployment session because the restricted runner denied Vitest/esbuild access to the config path.

## Product gaps and release limits

1. Offline client and loan-application drafts: not implemented; no real-device/interrupted-connectivity test.
2. Personal Firebase administrator UID linkage: pending the owner's exact Firebase UID. Do not grant admin by email guess or auto-provision privileges. The deployed app can be reached at `https://upfund.microrcredit.workers.dev`.
3. Custom domain and Firebase authorised-domain/callback configuration: not done. The workers.dev account suffix has a typo; changing the account subdomain or DNS is owner-controlled.
4. Load/stress testing at a user-approved realistic institution size: not done. Existing concurrency integration tests are not a load test.
5. Chart of accounts entries remain unclassified until institution-approved mappings are entered. Financial statements/close must show incomplete configuration; do not invent mappings.
6. Loan policy breadth (fees, interest method variants, tax, provisioning, write-offs/recoveries and institution-specific regulations) needs audit/configuration beyond the starter 10% monthly and seven-day grace setting.
7. Device E2E, auth callback/password-reset flows, backup/restore, disaster recovery, external provider integration and full workflow E2E need further evidence.
8. No claim of regulatory compliance, product parity, full production readiness, or stress capacity is established.

## Local resources and safe handling

All paths below are on the user's Windows machine and should not be uploaded to a public issue or pasted into chat.

- PostgreSQL binary archive downloaded from the official EDB download host and signature-checked binaries: `C:\Users\DELL\Documents\Codex\.upfund-local-postgres17\postgresql-17.12-4-windows-x64-binaries.zip` (386,261,230 bytes).
- Extracted PostgreSQL binaries and local disposable cluster: `C:\Users\DELL\Documents\Codex\.upfund-local-postgres17\pgsql` and `C:\Users\DELL\Documents\Codex\.upfund-local-postgres17\data`; `server.log` is in the same folder. The PostgreSQL process may still be running. Check port/process before starting another instance. Keep this test cluster until its contents are no longer needed; do not delete it as cleanup without explicit review.
- Local-only DB connection config/password: project `.env.local.test` (ignored by Git). Never print the file. It points only at local `upfund_test`.
- Beta environment credentials/settings: project `.env.beta` (ignored by Git); may contain user-supplied sensitive connection values. Never print/share/commit it.
- Firebase test-login credentials: `BETA_TEST_LOGINS.local.json` (ignored by Git). Never print/share/commit it. Rotate any test credentials if the user requests.
- `.env.beta.example` and `.env.example` are templates and safe to review for variable names, but verify they contain no accidentally copied secrets before sharing.
- Schema baseline artifact: `reports/SUPABASE_SCHEMA_BASELINE_2026-12-22.json`; inspect before migrations and compare to current remote state.
- Local generated caches/dependencies include `.npm-cache`, `.pnpm-store`, `.wrangler`, `node_modules`, and build outputs (`client/dist`, `dist`). They are not authoritative source and should not be used as schema or release evidence.

## Independent review brief

Review the repository and current production state independently before adding features. Do not trust the earlier summary as proof. First preserve the dirty working tree and determine exactly which changes are staged, unstaged, untracked, and included in the deployed Worker version. Then cross-examine:

1. Compare the deployed Worker version/time and its live assets/routes against the source tree and Wrangler config. Verify health, root PWA, auth-required APIs, cron binding and Hyperdrive binding. Do not publish another deployment until review and user release intent are clear.
2. Check migration ledger 001–030, the baseline JSON, current Supabase schema/objects/RLS/policies/functions/triggers/indexes/advisor output and whether any new real/test data appeared. Use read-only inspection first; no reset/drop/overwrite.
3. Rerun all 254 tests against the isolated local PostgreSQL database; verify database URL is local before running integration tests. Confirm payment posting balances, application lifecycle, reconciliation/idempotency/concurrency, time-zone date filtering, PAR/grace semantics, accounting period locking, and close validation.
4. Trace each loan calculation from product configuration through schedule generation, current payment allocation, ledger journal, reporting and financial statements. Check the actual/360 assumptions and ensure default 10% monthly/7-day grace are clearly marked as institution-editable starter policy. Look for places where old products/loans could be unintentionally recalculated.
5. Confirm financial statements are blocked/flagged while CoA classifications are unapproved; verify all journal account mapping and balance sheets against a manually worked example. Review period close, reversals, adjustment paths, expense/cashbook/budget functions and what is genuinely absent.
6. Inspect Firebase project identity and exact user UID mapping. Distinguish the seven test accounts from the user's personal admin account. Test least privilege, admin-only policy writes, branch/client isolation, token refresh/expiry and logout; do not disclose test credentials.
7. Review PWA/offline behavior. Treat client/application offline drafts as missing until implemented and verified for restart, session expiry, client-before-application ordering, duplicates, conflict resolution and real devices. Do not claim collection queue tests cover draft sync.
8. Review the custom domain requirement. Confirm exact domain ownership/availability, DNS and Firebase authorised domains from the owner; do not purchase/register, change DNS or alter Cloudflare account workers.dev suffix without explicit instruction.
9. Design and run a load test only after defining intended concurrent users/branches/operations with the owner. Report latency percentiles, throughput, error rate and DB resource behavior. Do not infer capacity from integration tests.
10. Check security, dependency/build reproducibility, backup/restore, rollout/rollback, secrets scanning and all files included in the working-tree deployment. Avoid public artifact sharing because local credential files exist (they are gitignored but still on disk).

Finish with a capability matrix (verified, incomplete, policy input required, owner action required, external integration excluded) and a concrete list of what the owner must supply. No blanket “complete/production ready” claim without evidence for each workflow.

## Safe commands (PowerShell)

Run from the repository root. Never echo `.env.local.test`, `.env.beta`, or `BETA_TEST_LOGINS.local.json`.

```powershell
git status --short
git diff --stat
npm run typecheck
npm run lint
npm test
npm run build:cloudflare:production
```

For DB-backed tests, load `.env.local.test` into the process environment without printing its contents and confirm its host/port is local before `npm test`. Do not run tests against the hosted Supabase URL. `npm run cloudflare:deploy` is a production mutation; only run after the reviewer has verified source, tests and release authorization.
