# Upfund comprehensive product and architecture plan

Status: active build plan based on the repository review and LoanTabs trial screenshots supplied by the owner. This plan is not release evidence or a claim of feature parity.

## Product boundaries

### Confirmed

- One organisation, with branch-aware operations and one role per staff user.
- Firebase Authentication for sign-in and PostgreSQL as the authoritative data store through Cloudflare Hyperdrive.
- Responsive PWA: desktop management and accounting, mobile-first field collection and client/application capture.
- Offline collection capture is supported. Offline client and loan-application draft editing and sync are required.
- Approval, disbursement, financial posting, and reconciliation decisions require a live server connection.
- Group lending and MTN/Airtel integrations are excluded for now.
- Client savings/current accounts and SACCO are deferred, as confirmed by the owner; they need separate product and accounting designs.
- The starter lending policy is an editable administrator setting: 10% monthly and seven grace days. Existing loans must retain their approved snapshots unless an explicit controlled change is made.
- Financial classifications and institution-specific accounting policy must be approved by the institution; the product must show incomplete setup instead of guessing.

### Owner-provided lending defaults (2026-12-24)

- Country: Uganda; currency: UGX; timezone: Africa/Kampala.
- Initial products: Business loan and Personal loan.
- Principal limits: UGX 50,000 to UGX 3,000,000.
- Product rate range: 10% to 20% **per month**. Admin selects flat or reducing-balance interest per product.
- Repayment frequencies: daily, biweekly, or monthly.
- Term: 14 to 28 days. Because this is a short term, product setup must validate that chosen installment count and frequency can produce a valid schedule within the selected dates; do not silently extend maturity.
- Grace period: 7 days.
- Fees depend on terms and conditions. Penalty type is percentage-configurable, with frequency/maximum/amount fields, preview and reversal; disabled until configured and enabled by an admin.
- Collateral and guarantors are conditional per product/loan.
- Institution category confirmed: UMRA Tier 4 non-deposit-taking MFI. Provisioning configuration must follow the applicable current UMRA category rules and remain admin-controlled/audited; do not combine it with deposit-taking MDI/SACCO provisions.
- Contract wording is editable; templates are drafts pending legal review. E-signatures are approved for inclusion.
- Default workflow recommendations: independent maker-checker approval, reasoned and audited decisions, in-app notifications, calendar of installments/maturities/follow-ups, branch-scoped permissions, and configurable policy rather than hard-coded institution assumptions.

### Remaining policy and owner inputs

- No institution-approved chart-of-accounts mapping or financial close signoff is recorded in the reviewed evidence.
- Personal Firebase administrator UID, custom domain, target workload for stress testing, and live hosted migration state remain unverified.

## Experience design

### Information architecture

Keep the product centred on the work staff do every day:

1. **Overview** — role-specific tasks plus a compact portfolio summary for administrators and managers.
2. **Lending** — clients, applications, loans, collections and payment history.
3. **Money** — reconciliation and accounting. Add cash accounts, bank statements, tills and operating expenses as controlled finance modules, not as decorative report links.
4. **Reports** — a small catalogue of implemented reports with date/branch scope, definitions, freshness and export.
5. **People** — team, role, branch and effective-access summary.
6. **Administration** — institution and product policy, accounting configuration, access changes and audit.
7. **Help** — searchable guides and contextual help; release notes show shipped work separately from planned work.

Desktop uses a persistent sidebar and dense, filterable management tables. Mobile uses a compact bottom navigation for the current role's top tasks, large controls, one-column forms, visible sync state and record cards instead of wide tables. The client portal stays separate from internal staff navigation.

### Role workspaces

- **Admin:** organisation setup, product policy, account mappings, team/access, audit and cross-branch review.
- **Manager:** branch portfolio, application decisions, assignments, variance review and operational oversight.
- **Officer:** client capture, application drafts, KYC/risk work, assigned loans and follow-up.
- **Collector:** today’s assigned route, payment capture, receipts and offline queue status.
- **Accountant:** payment evidence, reconciliation, journal/statement review, account mapping and period controls as authorized.
- **Marketing:** explicitly limited, aggregated product-reach information; no borrower/loan write access.
- **Client:** own applications, loans, payment history and receipts only.

The authenticated server-resolved identity is authoritative. Navigation may hide unavailable actions, but every API command must still enforce role, permission, branch and client scope.

### Screen behaviour

- Overview cards distinguish loading, unavailable, zero and stale data; every amount has currency, date window and a path to its records.
- Application and loan forms use progressive steps, show product defaults, explain changed terms, and preview the server-equivalent repayment schedule before submission.
- Borrower capture starts with minimum required fields and reveals optional KYC, business, guarantor, collateral and document sections only when relevant.
- Approval and posting are separate stages. Financial changes include a reason and preserve a visible history.
- Reports do not appear as available until their calculations, access boundaries and empty/error states exist.
- Help is contextual and searchable. Avoid exposing sensitive borrower information to an AI feature.

## Architecture

Keep a modular monolith: one PWA, one authenticated API boundary, one PostgreSQL authority. Split modules in code by domain without introducing microservices before workload or team needs justify them.

```mermaid
flowchart LR
  UI[Responsive PWA] --> AUTH[Firebase identity]
  UI --> API[Typed API commands and read models]
  API --> ACCESS[Role, permission, branch and client checks]
  ACCESS --> DOMAIN[Application, lending, collection and finance modules]
  DOMAIN --> PG[(PostgreSQL through Hyperdrive)]
  DOMAIN --> EVENTS[Audit and append-only financial entries]
  PG --> READS[Scoped reporting read models]
  UI --> LOCAL[User-namespaced IndexedDB drafts and collection queue]
  LOCAL --> SYNC[Online-only authenticated sync]
  SYNC --> API
```

### Domain responsibilities

- `identity-access`: Firebase UID mapping, active user, role permissions and scope.
- `clients-applications`: client profile, application state machine, KYC/risk evidence, guarantors and collateral.
- `loan-servicing`: product policy, schedule generation, approval, disbursement, restructuring and lifecycle changes.
- `collections-payments`: field capture, receipts, allocation, idempotency, reconciliation and reversals.
- `accounting`: chart of accounts, journal posting, period controls and financial statements.
- `reporting`: read-only, scoped metrics derived from authoritative services.
- `offline-sync`: local draft/payment persistence, dependency-aware replay, duplicate protection and conflict resolution.
- `platform`: PWA shell, help, settings, audit, telemetry, backups and deployment.

The browser must not calculate authoritative balances or write directly to PostgreSQL/Firebase database. Posted money events are server-generated, idempotent, linked to a source operation and represented by balanced ledger entries. Corrections use reversals or explicit adjustments.

## Offline contract

Local data is private to the signed-in Firebase UID and device. It is not a second financial ledger.

- Cache only the minimum reference data needed to draft; do not cache broad borrower lists or sensitive documents without a separate security design.
- Client and application drafts have stable local IDs, created/updated timestamps, explicit local/syncing/synced/needs-review states and a server mapping after successful sync.
- An application referencing a locally created client syncs only after that client has a confirmed server ID.
- Retries use server-supported idempotency keys. A timeout after server commit must not create a duplicate on retry.
- Conflicts keep the local draft intact and show a clear review action. They are never silently discarded or merged over a newer server record.
- Sign-out and user switching never expose another user’s local drafts. Expired sessions pause sync until sign-in; approval and money decisions never queue offline.
- PWA shell works offline after a successful visit. Actual browser/device behaviour still requires verification on supported phones and desktop browsers.

## Build sequence

### Stage 0 — source and release truth

- Reconcile handoff and independent-review contradictions: source commit, deployed Worker version, remote migration ledger and current baseline.
- Preserve and identify the two untracked report/SQL files before deciding whether they belong in the repository.
- Confirm no hosted mutation is required for the next source-only stages.

### Stage 1 — access and application foundation

- Use the authenticated role in the shell; do not restore role identity from browser storage.
- Add a team/access administration experience only after defining safe invitation and UID-linking behaviour.
- Expand client profile fields and application capture with progressive disclosure and audit-safe storage.
- Add durable offline client/application drafts and dependency-aware idempotent sync.

### Stage 2 — lending usability

- Add product-backed loan/application schedule preview using the same schedule rules as the server.
- Improve loan lifecycle queues, late-payment review, payment register and clear repayment history.
- Add contract template/version and document lifecycle only after institution-approved wording and storage/retention rules are supplied.
- Preserve maker-checker approval and disbursement controls; never make these available offline.

### Stage 3 — finance controls

- Finish chart classification and statement/close setup using institution-approved mappings.
- Add operational cash accounts and cash ledger, then till controls and bank statement reconciliation with explicit separation of duties.
- Add expenses, other income, payables, budgets, tax or fixed assets only with their accounting mappings, approval policy and source-document retention rules.
- Keep savings and SACCO in a separate scope and ledger design unless the owner confirms their inclusion.

### Stage 4 — management and support experience

- Extend Overview with defined, scoped metrics and a calendar for installments, maturities and collection planning.
- Add a consolidated approvals inbox and actionable notifications.
- Add role-based setup guides, searchable Help and versioned release notes.
- Reorganize reports into a concise catalogue of implemented, verified reports.

### Stage 5 — release evidence

- Verify local database integration suite, build, lint and dependency reproducibility.
- Independently verify remote migration ledger/schema and compare deployed Worker artifact to a committed source revision.
- Verify Firebase role mappings and real login/refresh/logout flows without exposing credentials.
- Run device-based offline tests for restart, expiry, retries, duplicate prevention, conflicts and user switching.
- Perform backup/restore rehearsal and an owner-sized load test with approved workloads and explicit latency/error targets.
- Publish only after owner-controlled items are complete; do not change DNS or apply hosted migrations as an incidental build step.

## Acceptance checklist by capability

| Capability | Source status from review | Completion evidence still needed |
|---|---|---|
| PWA, Firebase auth, Hyperdrive, API | Implemented/configured in source; live identity not independently verified | Login lifecycle, deployed source/version and live DB check |
| Role/branch/client enforcement | API guards and role permission resolution exist | Role-by-role and cross-branch end-to-end evidence; consistent shell identity |
| Core lending and payments | Lifecycle, posting, reconciliation, audit and local payment queue exist | Complete workflow regression and hosted data verification |
| Offline client/application drafts | Missing | IndexedDB, idempotent sync, conflict and real-device evidence |
| Borrower data and documents | Client form currently minimal; no full profile/document lifecycle | Institution-required data fields, privacy and retention rules |
| Cash/bank/till finance | Collection reconciliation exists; these operational finance modules are missing | Domain, permissions, ledger integration and statement/till workflows |
| Accounting | Chart, journal evidence, statements and period controls exist | Approved account mappings, worked examples and close signoff |
| Contracts | No matching Upfund screen found | Approved template, storage/retention, issue/sign/revoke workflow |
| Home, Help, notifications, release notes | Role action center exists; broader screens missing | Implemented routes, user guidance and event delivery evidence |
| Savings/SACCO | Deferred by owner | Separate product and ledger design if reconsidered |
| Custom domain, load, backup/restore | Not verified/owner-dependent | Owner decisions and observed verification evidence |

## Owner inputs that cannot be inferred safely

1. Institution-approved chart-of-accounts mapping and financial close policy.
2. The Firebase UID that should map to the personal administrator account.
3. Intended user/branch/transaction volumes and acceptable load-test latency/error limits.
4. Custom domain choice and confirmation of who controls its DNS.

Until supplied, development should preserve safe defaults and visibly mark policy-dependent finance as incomplete. No document, report card or vendor feature description counts as proof of an implemented workflow.
