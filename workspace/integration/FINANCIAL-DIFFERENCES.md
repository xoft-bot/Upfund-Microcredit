# Financial differences — owner/accountant decisions still open

Original Upfund is the only eventual financial authority. The integration adapter contains no calculation or allocation implementation and never imports trial engine results.

| Area | Original Upfund code @ c879be5 | Demo illustration | Required decision |
|---|---|---|---|
| Interest | annualRatePercent × cycle days × instalments / 360, on original principal; rounded integer total (server/src/services/schedule.ts) | monthlyRate × cycleDays × instalments / 30 (trial/engine.ts buildQuote) | Confirm exact product terms; monthly=annual/12 is algebraically equivalent only for identical fixed day-count assumptions, not a product approval |
| Flat/reducing | fixed original-principal interest, not reducing balance | flat illustration | Do not label original terms as reducing balance; accountant must confirm product policy |
| Due dates | monthly setMonth (calendar rollover); biweekly +14 days | +cycleDays for each instalment | Month ends can diverge materially; choose approved schedule semantics in original backend |
| Schedule anchor | schedule built during application decision/approval (lifecycle.ts), before disbursement | built during trial payout | Confirm first due/approval-versus-payout anchor; no adapter adjustment |
| Allocation | principal → penalty → interest; sequential original open schedule allocations (payment-posting.ts and payment-allocation.ts) | adjustable allocation scope/order | Confirm policy; trial settings do not reconfigure original Upfund |
| Closure | payment-posting updates to completed when outstanding principal reaches zero, even if other components remain | selectable all_components/principal rules | Owner/accountant must decide; principal-only closure can leave interest/penalty uncollected |
| Fees | original product API lacks frontend processingFee/lateFee fields | illustrative percentage fees | No zero fee assumption; missing terms block product/quote integration |
| Overpayment | original overpayment holding and reversal restoration | credit/refund illustration | Holding, refunds and recovery workflows need explicit mapping/approval |
| PAR | original manager report configurable principal-at-risk ratios | trial thresholds/illustrative total views | Confirm denominator, threshold, grace/timezone; do not equate collection efficiency and on-time percentage |

No rule was changed in original Upfund, no real posting occurred, and no financial decision above was silently resolved. The original c879be5 code exists; deployed rule state and commit remain unverified.


## Seen while running the original code (28 December 2026)
None of these was changed. The Upfund workspace shows each as the original reports it.

1. **A loan completes with interest unpaid.** UGX 900,000 repaid in principal, UGX 45,000 interest still open, status `completed`; it can no longer take a payment. The loan screen shows "Left unpaid". (`payment-posting.ts`)
2. **Each instalment is paid principal first, then penalty, then interest.** A payment of UGX 345,000 became 300,000 principal and 45,000 interest. (`payment-allocation.ts`)
3. **A write-off posts nothing to the accounts.** It is a change of status only. The form says so. (`lifecycle.ts`)
4. **A client can pass the identity check once.** The single identity record per client only moves on from `pending`, so a second application, or a first one from a client checked earlier, is refused with an unexplained error. The original's own way round is to send fresh evidence first, which sets the record back to `pending` and overwrites the earlier evidence (the audit trail keeps it). The application screen now says this and offers that step. **This affects every returning borrower; decide whether it is intended.** (`state-machines.ts:9`, `lifecycle.ts:456`, `routes/kyc.ts:55`)
5. **An assignment that started today cannot be ended with the last day left empty.** The date comparison fails and the original answers that the end date is before the start. The form fills in today instead. (`collector-assignments.ts:227`)
6. **Statements are incomplete until every account is classified.** The original says so and the screen repeats it.
7. **A batch cannot post without an allocation policy and four capital pools per branch.** No screen or address in the original creates them; the check inserts invented ones the way the original's own tests do. **Confirm the real ones exist before staff use Reconciliation.**
8. **Several refusals arrive as error 500 with no reason** (a payment already in a batch, a stage already passed). They are shown as refusals that saved nothing.
9. **A newly paid-out loan is missing from an officer's assigned loans** until its first payment (`collection-queries.ts`). The screen says where to find it.
