# Upfund production capability assessment

Assessment date: 2026-12-22. This review compares repository code with capabilities currently advertised by [LoanTabs for microfinance institutions](https://www.loantabs.com/solutions/microfinance-institutions/). Vendor marketing statements are not independent product tests.

## Built in the local production source

| Area | Current implementation |
| --- | --- |
| Loan lifecycle | Client and application records, underwriting/status workflow, disbursement, repayment schedules, payment posting and reconciliation |
| Organisation access | One organisation data model, branch scoping, and staff roles with role/permission checks |
| Field work | PWA collection queue, idempotent sync, conflict review, reconciliation and variance evidence |
| Portfolio management | Manager dashboard, branch comparison, collection efficiency and configurable PAR thresholds |
| Accounting evidence | Balanced ledger posting, trial balance, journal audit/export, configurable chart of accounts and financial statement views |
| Close controls | Admin-managed periods, close snapshots, pending-reconciliation and classification checks, and database posting locks for closed periods |
| Application security | Guarantors and collateral records, consent confirmation, branch scope, audit trail and independent collateral review |
| Loan changes | Maker-checker restructuring that preserves current unpaid balances and versions repayment schedules |
| Data onboarding | Branch-scoped client CSV preview and idempotent all-or-nothing import, capped at 500 rows per batch |
| Exports | Spreadsheet-safe CSV exports for branch reporting, trial balance and journal lines |
| Database keepalive | Worker scheduled `SELECT 1` through Hyperdrive every three days, plus an on-demand health endpoint |

Migrations 023–030 have been applied to the confirmed test-data Supabase project. Migrations 001–030 are recorded. The verified local ledger/reporting fixes were deployed to production Worker version `c2b620aa-3645-4fb8-b902-5367d2c2b8d1` on 2026-12-23.

## Remaining product work before calling this capability-complete

| Area | Current gap or release check |
| --- | --- |
| Financial accounting | No institution-approved account mapping has been supplied. Accounts start unclassified, so statements remain explicitly incomplete until the admin configures the chart. Expense capture, cashbook, budgets, tax and institution-specific provisions are not established as complete. |
| Financial close | Core close logic and constraints pass local PostgreSQL tests. Institution-approved mappings and close-operation signoff remain outstanding. Multi-currency close reporting needs a dedicated per-currency close snapshot before a multi-currency deployment. |
| Loan policy breadth | Admin-only product settings now provide a 10% monthly starter rate and configurable 0–365 day grace period. New loans snapshot grace days; schedules use a 360-day interest basis. Fees, top-ups and institution-specific/regulatory policy still need review. |
| Mobile money | No authenticated MTN/Airtel provider callback and settlement reconciliation is configured. Provider credentials, callback contracts and test access are required. |
| Notifications | Automated SMS/WhatsApp delivery and delivery monitoring are not verified or configured. |
| Offline workflow | Collection capture and retry/conflict behavior have tests. Offline client and loan-application drafts are not implemented. Device coverage and long-disconnected conflict handling also remain unverified. Approval, disbursement and reconciliation remain online controls. |
| Migration | Client CSV import exists. Loan/history import, migration reconciliation, and signed PDF statements/contracts are not established. |
| AI | No AI portfolio assistant; defer until production data controls, permissions and reporting definitions are stable. |
| Load and security | No representative load/stress run or external provider test has been completed. Automated authorization and database concurrency tests pass. Hosted Firebase role flows and offline editing still need authorized end-to-end checks. |
| Deployment | Production Worker `upfund` is live at `https://upfund.microrcredit.workers.dev`; the PWA and database health returned HTTPS 200 after deployment. The account suffix is misspelled and no custom domain is attached. |

Group lending is intentionally excluded from this product scope. Savings/deposits are also not included in the current build because they need their own product and accounting rules.

## Verification performed

- TypeScript project check passed.
- The full local suite passed: 44 files, 254 tests, including all 72 PostgreSQL integration tests, against an isolated PostgreSQL 17.12 database with migrations 001–030.
- TypeScript production build and ESLint passed.
- The live Worker has Hyperdrive, static assets, and the three-day `SELECT 1` scheduled check. Version `c2b620aa-3645-4fb8-b902-5367d2c2b8d1` is live; the PWA and `/health` each returned HTTP 200 and the health payload reported database `up`.
- Supabase migration 030 set starter products to 120% annual equivalent (10% monthly) and 7 grace days. Both `loan_products` and `loans` retain forced RLS. Security advisor lints are empty; 70 unused-index notices remain informational because the project has no representative workload.
- Migrations 001–030 are recorded by the Supabase migration service. Existing loan schedules were not recalculated.
- Firebase sign-in and admin edits were verified earlier for the seven test roles; the user's personal administrator UID is still not mapped. Offline replay on a real device, custom domain, and stress testing remain unverified.

### Local PostgreSQL regression fixes (2026-12-23)

- Payment allocation now credits the seeded `loan.receivable` account consistently with disbursement posting; the reconciliation expectation matches that account.
- Integration-test ledger fixtures use the migration-seeded `stage1.debit` and `stage1.credit` accounts.
- Reporting date filters now convert `timestamptz` to UTC before comparing with ISO calendar dates. This fixed same-day collections/disbursements disappearing when PostgreSQL's session timezone differed from UTC.
- Collector overdue age now reflects the configured seven-day grace period; the test expects four days overdue for a schedule ten days past due with seven grace days.
- Verification: 44 test files and 254 tests passed; Cloudflare production build and lint passed. No hosted DB migration was needed. The fixes were deployed and the live health endpoint reports database connectivity.

This is a release-status review, not production certification or a claim of feature parity. Passing automated tests does not validate hosted authentication, device behavior, financial policy approval or throughput under production load.
