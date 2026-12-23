# Upfund existing workspace parity audit

Scope: lending and operations shown in the supplied LoanTabs screenshots. Savings and SACCO are explicitly out of scope for this pass. This is a source-level route/component audit; it is not a claim of production feature parity.

## Tab-by-tab comparison

| LoanTabs surface | Upfund implementation | Parity finding | Needed expansion |
|---|---|---|---|
| Home / dashboard | Role-aware Action Center, queue KPIs, manager/accountant/collector/marketing dashboards | Partial. Strong role focus, but no broad portfolio composition, cash position, due calendar, recently disbursed, maturities, aging, or branch comparison on the general home | Data-backed overview API and desktop dashboard with branch/date context, drilldowns, due/maturity/risk panels; mobile prioritized task cards |
| Calendar | No calendar route or event API | Missing | Installments, maturities, promises, meetings and application dates with source links, week/month navigation, filters and timezone-safe dates |
| Approvals | Application decision workflow exists; no consolidated approvals inbox | Partial | Maker-checker inbox for loan and configured financial actions, decision history, aging, filters, bulk-safe review where allowed |
| Notifications | No notification center or delivery preferences/inbox | Missing | Persisted recipient-scoped notification records, unread/read state, deep links, delivery status; never report a notification as sent without provider confirmation |
| Borrowers / clients | Client list/import/create/detail exist | Partial | Complete profile fields, deduplication review, KYC state/documents/consent, contact/address, client-level applications/loans/payments and activity tabs |
| Guarantors | Guarantor capture is tied to application security; no standalone guarantor register | Partial | Relationship and consent, identity/contact, linked exposure, guarantees, verification/release state and borrower/loan drilldowns |
| Collateral | Collateral capture/review exists on application; no standalone register | Partial | Asset register, ownership/valuation/evidence, lien/pledge state, linked exposure, release and history |
| Loans | Applications and loan records/queues exist, including schedules and restructuring | Partial | Product selection/management breadth, detailed status tabs and filters, fee/penalty controls, lifecycle/contract state, safe close/write-off/recovery paths and richer portfolio summary |
| Repayments | Offline-capable payment capture, receipts, queue and reconciliation exist | Partial/strong core | Branch-wide payment register, receipt reprint, edit/reverse with reason and audit, method/account filters, payment allocation display and export |
| Late fees | No separate due-fee queue/action surface found | Missing | Configurable penalty rules, preview, due/needs-review/not-charged queues, idempotent charge action, reversal and audit. Do not invent institution policy |
| Loan calculator | Schedule generation exists for persisted loans; no standalone calculator | Partial | Reuse the production schedule engine in a non-posting calculator for product/amount/rate/term/frequency/fees, with clear assumptions and no persistence |
| Contract templates | No template editor, issue, sign or void flow found | Missing | Versioned templates, allowed field insertion, preview/PDF, permissions, issue/sign/void lifecycle and immutable loan snapshot |
| Settings | Admin policy, PAR thresholds and accounting controls exist; no personal settings hub | Partial | Profile, branch preferences, notification preferences, session/security entry points and clear separation from admin institution policy |
| Help & updates | No in-app contextual help or release notes surfaces found | Missing | Searchable task guides contextual to route and role, release notes and support path; links must resolve to real owned content |

## Cross-cutting quality findings

- Current desktop shell is a compact role rail plus topbar and one-column route content. It lacks a dense, multi-pane operations workspace, persistent filter context, dashboard comparison, and cross-module work surfaces shown in mature lending systems.
- The current mobile shell has a drawer and collector/officer bottom navigation. Mobile collection capture and offline queue are real strengths. Other screens need tested responsive table behavior, touch-sized controls, and route-specific task order.
- Route guards are role-aware and server authorization remains authoritative. New tabs must be added to both navigation and route access tests; hidden UI cannot substitute for API authorization.
- Existing accounting behavior is deliberately cautious: unclassified chart accounts block/flag financial reporting. Preserve this and require institution approval for mappings, fees, tax and period-close policy.
- Existing application-security endpoints capture guarantors and collateral, but those are not equivalent to searchable registers or complete lifecycle management.
- No `Calendar`, `Approvals` inbox, `Notifications` page, standalone `Late Fees`, `Loan Calculator`, or `Contract Templates` route is declared in `client/src/routes.tsx`.

## Build order

1. Establish a shared workspace frame: desktop sidebar groups, branch/date context, global search, command actions, route breadcrumbs, notifications entry, and narrow-screen navigation without changing server role boundaries.
2. Complete existing lending records first: client profile/KYC and history; guarantor/collateral registers; loan lifecycle tabs and repayment register. Wire every action to an existing API or add the matching authenticated, audited endpoint before showing it as actionable.
3. Add the missing operational surfaces: approvals inbox, calendar, notifications center, late-fee review, calculator and contract templates. Keep calculator read-only; enforce maker-checker and immutable history for posting actions.
4. Expand reporting/dashboard from verified server figures only. Add branch/date filters and linked drilldowns. Distinguish zero, unavailable, stale and loading values.
5. Add route-level automated tests for visible links, role access, route rendering and API failure states; add browser console and desktop/mobile viewport sweeps. No silent catch or “success” toast without confirmed server response.
6. Run the local full suite and production build; perform beta workflow E2E with synthetic data; only then deploy. Do not apply financial schema changes to production without reviewed migrations and institution signoff.

## Completion standard

A tab is complete only when its list/detail/create or decision flow has a defined data contract, server-side authorization, validation, loading/empty/error states, audit behavior where it changes records, working navigation, responsive treatment and regression coverage. A screen that only looks complete is not counted as parity.
