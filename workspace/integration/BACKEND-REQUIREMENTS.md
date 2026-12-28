# Backend implementation requirements and acceptance criteria

Optional additions to original Upfund. Nothing here is built or approved, and the workspace works without them; it says what is not provided.

## Required to complete Client 360
Propose `GET /api/v1/clients/:id/workspace?page=1&pageSize=25` with `{client, financials:{currency,principalOutstanding,totalOutstanding,interestOutstanding,penaltyOutstanding,creditHeld,asOf}, applications:{items,total,page,pageSize}, loans:{items,total,page,pageSize}, payments:{items,total,page,pageSize}, unavailableFields:string[]}`. Any unavailable amount is null with its name in unavailableFields, not zero. Add server-side clientId filters to current paged application/loan/payment feeds instead if separate paging is preferred.
Acceptance: branch/officer/collector/client access enforced on the server; borrower totals cover all authorised records, not a page; no unrelated records returned; missing financial decisions remain explicit. Contact/identity fields need defined ownership, validation, audit and field permissions before supporting edits.

## Full loan financial record and statement
Propose `GET /api/v1/loans/:id/statement?from=YYYY-MM-DD&to=YYYY-MM-DD` with `{loanId,currency,asOf,openingBalance,closingBalance,principalOutstanding,interestOutstanding,penaltyOutstanding,chargeOutstanding,totalOutstanding,daysOverdue,entries:[{id,at,type,amount,principal,interest,penalty,charge,credit,balanceAfter,reversesId}],schedule,unavailableFields}`. Amounts are integer UGX or null; dates and overdue days are computed in original authoritative timezone. Do not aggregate schedule components in the browser. Existing native schedule remainingAmount excludes charges (lifecycle.ts:418–432); accountant must confirm the correct debt rule before changing it.
Acceptance: ledger/allocations/statement agree through payout, partial/full payment, reversal and overpayment; exact timezone, closing rule and credit policy documented; principal-only debt never labelled total debt; reversal is append-only and linked to original entry.

## List aggregates and bounded feeds
Propose extending original paged responses with `aggregates:{currency,amount:null|integer,counts:Record<string,integer>,asOf}`, `unavailableFields`. Add authoritative clientId/loanId/date/method filters and deterministic paging. Do not return zero for an unsupported aggregate. KYC queue currently caps at 250, notifications at 100 and reconciliation queue at 100: add cursor/total metadata for growing feeds.
Acceptance: count/amount match server filtering across pages; requests remain bounded at 1,000+ users; unsupported filters rejected rather than ignored; all current role and branch restrictions persist.

## Calendar and unified activity
Propose `GET /api/v1/calendar?from&to&page&pageSize&assignedTo` returning `{items:[{loanId,clientId,dueOn,principalDue,interestDue,chargeDue,remainingAmount,state}],total,page,pageSize,asOf}`. Propose `GET /api/v1/activity?page&pageSize&entityType&entityId` with typed authorised activity rather than invented sentences.
Acceptance: loan schedules and report due amounts agree; original server owns overdue/timezone; no whole-list download; timeline/audit/notifications expose only allowed records. Current application timeline and audit are implemented separately.

## Identity host and lifecycle
No new sign-in system is implemented. Mount `/upfund` from the original per-user Firebase host and inject a local-only token-provider function before navigation. Session role and permissions must come from original `/api/v1/session`; reject client/marketing identities for staff workspace. Add original-host logout/session-change handling to cancel queries and clear caches before the next user's workspace mounts.
Acceptance: expired/revoked token prevents records/actions; role and branch checks hold on every endpoint; two users cannot see cached records from one another; no shared/service credentials; local CORS only in the isolated Codex environment. Production origins remain refused by this development connector until separately reviewed release configuration exists.

## Non-idempotent native workflows
KYC, risk, decision, client/application create, guarantor/collateral, status and product/settings edits have no universal idempotency/expected-version contract. The UI does not automatically repeat them after an uncertain reply. Propose `expectedVersion` and idempotency key fields for these commands, returning `{id,version,created,stage}` and HTTP 409 for stale state.
Acceptance: interrupted acknowledgement can be retried unchanged without duplicate clients/risk evidence; concurrent reviewers receive a conflict and latest version; no self-approval loophole. Payment/payout/reversal keep existing stable keys; reconciliation keeps batchReference and immutable facts.

## Supplemental original operations now connected
Chart-account create/edit, accounting-period create/close, loan restructuring proposal/decision, collector assignment create/edit/end, client import preview/commit, collection queue, assigned loans and field-record first page are implemented as native staff operations. Imports and restructure schedules currently use explicit JSON-array editors; polished row editors remain a usability task, not missing backend code. Optional effective assignment dates and import file parsing are not provided. Field-record further pages, native cross-search and queue counts are adapter-only. Telemetry/health/audit-stream are not implemented in this lending workspace.

## Deferred / unsupported programme operations
No production-connected messaging, bank statement import/matching/transfers, client credits/refunds, write-off recovery, offline synchronization, PDF contract generation, document file upload/storage, staff CRUD, scheduled job control, full programme financial trends or original calculator endpoint is implemented here. The trial versions remain available in trial mode only. Savings/SACCO remain deferred. Do not treat a loan-status change as a ledger write-off workflow.

## Financial and release decisions
Retain original annual rate and flat/day-count semantics. Confirm monthly/calendar and biweekly schedule anchor, month-end dates, principal-first allocation, charges in remaining debt, principal-only closing, fees, overpayments, PAR windows and reconciliation separation of duties. Confirm original scheduler deployment/CORS/request budget in Codex; no provider settings were changed. Independent security review and genuine backend tests are prerequisites for release.
