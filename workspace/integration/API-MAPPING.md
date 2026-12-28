# Which original Upfund address each screen uses

Original source: https://github.com/xoft-bot/Upfund-Microcredit, `main` @ `c879be5b7c4bf8f065239140746281863d02b478`. All 68 addresses its Worker router registers are listed.
"Checked" counts the replies the original's own code gave during the two browser journeys on 28 December 2026 (status × times). It says nothing about the deployed site.

Field shapes: `src/lib/api/upfund/native.ts` and `schemas.ts`. A reply missing a field a screen needs is shown as unavailable, never filled in.

| Address | Screen or action | Original code | Checked |
|---|---|---|---|
| `GET /api/loans/:id/schedule` | Not used: the original's older duplicate of the address above |  | — |
| `POST /api/loans/apply` | Not used: the original's older duplicate of the address above |  | — |
| `GET /api/v1/accounting/accounts` | Accounting: accounts | `server/src/routes/accounting.ts:15` | 200 ×4 |
| `POST /api/v1/accounting/accounts` | Accounting: accounts | `server/src/routes/accounting.ts:17` | 200 ×1 |
| `PATCH /api/v1/accounting/accounts/:code` | Edit account | `server/src/routes/accounting.ts:22` | 200 ×1 |
| `GET /api/v1/accounting/periods` | Accounting: periods | `server/src/routes/accounting.ts:32` | 200 ×3 |
| `POST /api/v1/accounting/periods` | Accounting: periods | `server/src/routes/accounting.ts:33` | 200 ×1 |
| `POST /api/v1/accounting/periods/:id/close` | Close period | `server/src/routes/accounting.ts:38` | 200 ×1 |
| `GET /api/v1/accounting/statements` | Accounting: statements | `server/src/routes/accounting.ts:27` | 200 ×3 |
| `POST /api/v1/application-collateral/:id/review` | Review collateral | `server/src/routes/applicationSecurity.ts:29` | 200 ×1 |
| `GET /api/v1/audit` | Audit trail; record history | `server/src/routes/readApis.ts:298` | 200 ×26, 429 ×1 |
| `GET /api/v1/branches` | Branch picker; Settings | `server/src/routes/branches.ts:12` | 200 ×126 |
| `GET /api/v1/clients` | Clients · New client | `server/src/routes/readApis.ts:272` | 200 ×15, 401 ×2 |
| `POST /api/v1/clients` | Clients · New client | `server/src/routes/lifecycle.ts:24` | 200 ×3 |
| `POST /api/v1/clients/:clientId/kyc` | Identity evidence and review | `server/src/routes/kyc.ts:36` | 200 ×2 |
| `GET /api/v1/clients/:id` | Client record | `server/src/routes/readApis.ts:280` | 200 ×2 |
| `POST /api/v1/clients/import` | Import clients: save | `server/src/routes/clientImport.ts:18` | 200 ×1 |
| `POST /api/v1/clients/import/preview` | Import clients: check | `server/src/routes/clientImport.ts:13` | 200 ×2 |
| `GET /api/v1/collections/assigned-loans` | Collections (officer) | `server/src/routes/collectionQueries.ts:29` | 200 ×1 |
| `GET /api/v1/collections/queue` | Collections | `server/src/routes/collectionQueries.ts:11` | 200 ×3 |
| `GET /api/v1/collector-assignments` | Assignments · Assign | `server/src/routes/collectorAssignments.ts:44` | 200 ×8 |
| `POST /api/v1/collector-assignments` | Assignments · Assign | `server/src/routes/collectorAssignments.ts:58` | 200 ×2 |
| `DELETE /api/v1/collector-assignments/:id` | Edit route / End | `server/src/routes/collectorAssignments.ts:99` | 200 ×1 |
| `PATCH /api/v1/collector-assignments/:id` | Edit route / End | `server/src/routes/collectorAssignments.ts:85` | 200 ×1 |
| `GET /api/v1/field-collection-records` | Field records | `server/src/routes/readApis.ts:274` | 200 ×2 |
| `GET /api/v1/kyc/queue` | Identity checks | `server/src/routes/kyc.ts:12` | 200 ×7 |
| `GET /api/v1/loan-applications` | Applications, Approvals · New application | `server/src/routes/readApis.ts:270` | 200 ×7 |
| `POST /api/v1/loan-applications` | Applications, Approvals · New application | `server/src/routes/lifecycle.ts:39` | 200 ×3 |
| `GET /api/v1/loan-applications/:id` | Application record | `server/src/routes/readApis.ts:278` | 200 ×18, 404 ×1 |
| `POST /api/v1/loan-applications/:id/collateral` | Add collateral | `server/src/routes/applicationSecurity.ts:24` | 200 ×1 |
| `POST /api/v1/loan-applications/:id/decision` | Decide | `server/src/routes/lifecycle.ts:75` | 200 ×3 |
| `POST /api/v1/loan-applications/:id/guarantors` | Add guarantor | `server/src/routes/applicationSecurity.ts:19` | 200 ×1 |
| `POST /api/v1/loan-applications/:id/kyc` | Identity check | `server/src/routes/lifecycle.ts:60` | 200 ×3 |
| `POST /api/v1/loan-applications/:id/risk` | Risk assessment | `server/src/routes/lifecycle.ts:65` | 200 ×3 |
| `GET /api/v1/loan-applications/:id/security` | Guarantors and collateral | `server/src/routes/applicationSecurity.ts:14` | 200 ×18, 404 ×1 |
| `POST /api/v1/loan-applications/:id/submit` | Submit | `server/src/routes/lifecycle.ts:55` | 200 ×3 |
| `GET /api/v1/loan-applications/:id/timeline` | Application progress | `server/src/routes/lifecycle.ts:70` | 200 ×18, 403 ×1 |
| `GET /api/v1/loan-products` | Loan products (administrator) | `server/src/routes/loanProductConfig.ts:44` | 200 ×2 |
| `PATCH /api/v1/loan-products/:id/terms` | Edit terms | `server/src/routes/loanProductConfig.ts:59` | 200 ×1 |
| `POST /api/v1/loan-restructures/:id/decision` | Review schedule change | `server/src/routes/loanRestructuring.ts:24` | 200 ×1 |
| `GET /api/v1/loans` | Loans, Payouts | `server/src/routes/readApis.ts:271` | 200 ×11 |
| `GET /api/v1/loans/:id` | Loan record | `server/src/routes/readApis.ts:279` | 200 ×21 |
| `POST /api/v1/loans/:id/disburse` | Pay out | `server/src/routes/lifecycle.ts:80` | 200 ×3 |
| `GET /api/v1/loans/:id/restructures` | Schedule changes · Change schedule | `server/src/routes/loanRestructuring.ts:14` | 200 ×21 |
| `POST /api/v1/loans/:id/restructures` | Schedule changes · Change schedule | `server/src/routes/loanRestructuring.ts:19` | 200 ×1, 409 ×1 |
| `GET /api/v1/loans/:id/schedule` | Instalments | `server/src/routes/lifecycle.ts:52` | 200 ×23 |
| `POST /api/v1/loans/:id/status` | Change status | `server/src/routes/lifecycle.ts:85` | 200 ×4 |
| `GET /api/v1/notifications` | Notifications | `server/src/routes/notifications.ts:11` | 200 ×130 |
| `POST /api/v1/notifications/:id/read` | Mark read | `server/src/routes/notifications.ts:27` | 200 ×1 |
| `POST /api/v1/notifications/read-all` | Mark all read | `server/src/routes/notifications.ts:39` | 200 ×1 |
| `GET /api/v1/payments` | Payments, receipts · Record payment | `server/src/routes/readApis.ts:273` | 200 ×12 |
| `POST /api/v1/payments` | Payments, receipts · Record payment | `server/src/routes/payments.ts:23` | 200 ×5 |
| `POST /api/v1/payments/:paymentId/reverse` | Reverse | `server/src/routes/payments.ts:60` | 200 ×1, 409 ×1 |
| `GET /api/v1/portal/overview` | Overview; Loan products (all but administrators) | `server/src/routes/lifecycle.ts:20` | 200 ×28 |
| `GET /api/v1/queues/counts` | Menu and tab counts | `server/src/routes/readApis.ts:240` | 200 ×131 |
| `POST /api/v1/reconciliations/post-batch` | New batch · Review batch | `server/src/routes/reconciliations.ts:26` | 200 ×2, 500 ×1 |
| `GET /api/v1/reconciliations/queue` | Reconciliation | `server/src/routes/reconciliations.ts:12` | 200 ×7 |
| `GET /api/v1/reporting/par-thresholds` | Settings: PAR windows | `server/src/routes/parThresholdConfig.ts:23` | 200 ×4 |
| `PATCH /api/v1/reporting/par-thresholds` | Settings: PAR windows | `server/src/routes/parThresholdConfig.ts:30` | 200 ×1 |
| `GET /api/v1/reports/accountant` | Reports: ledger | `server/src/routes/accountantReporting.ts:16` | 200 ×2 |
| `GET /api/v1/reports/collector` | Reports: field | `server/src/routes/collectorReporting.ts:16` | 200 ×2 |
| `GET /api/v1/reports/manager` | Reports: portfolio; Overview | `server/src/routes/reporting.ts:16` | 200 ×21 |
| `GET /api/v1/search` | Search | `server/src/routes/readApis.ts:281` | 200 ×3 |
| `GET /api/v1/session` | Every screen: who is signed in | `server/src/routes/session.ts:6` | 200 ×126, 401 ×60, 403 ×2, 429 ×2 |
| `GET /api/v1/telemetry/audit-stream` | Not shown: technical monitoring, not lending work |  | — |
| `GET /api/v1/telemetry/health` | Not shown: technical monitoring, not lending work |  | — |
| `GET /api/v1/telemetry/pool` | Not shown: technical monitoring, not lending work |  | — |
| `GET /api/v1/telemetry/queues` | Not shown: technical monitoring, not lending work |  | — |
