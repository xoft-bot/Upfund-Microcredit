# Overdue processing

The scan considers disbursed and active loans with an open instalment
containing an unpaid component. Approved loans are excluded until payout.
An instalment becomes overdue on the day after its due date plus the loan's
grace days, using Africa/Kampala calendar dates. A borrower with no payments
can therefore become overdue. Partial payments leave the loan overdue while
an older instalment remains past grace. Defaulted loans retain their status
until all scheduled instalments have been paid.

Each transition locks and rechecks the loan and its schedules, then records
an audit event. A payment arriving after the scan can make the transition
unnecessary. Repeated cycles do not transition already-overdue loans again.
A loan completes only after principal and all open scheduled components are paid.

## Server setup required

For the Cloudflare Worker, the project now declares an hourly
`0 * * * *` scheduled event alongside the existing keepalive event.
Overdue processing runs only when `OVERDUE_SCHEDULER_ENABLED` is `true` and
`OVERDUE_SCHEDULER_ACTOR_USER_ID` is set to the existing Upfund database user
ID designated for automated audit records. The ID must reference a real
user row. These values must be present in the Worker environment. They have
not been set in any live environment by this change.

For the long-running Node server, the same two settings enable its scheduler.
`OVERDUE_SCHEDULER_INTERVAL_MS` defaults to 3600000 and must be at least
60000. Do not run both schedulers unnecessarily.

After a separately approved release, check the scheduled-event logs for
`overdue_detection_completed` and its processed/transitioned counts.
Investigate `scheduled_cycle_failed` if a cycle fails. A successful build
does not confirm that the production scheduled event has run.

## Local checks

The PostgreSQL integration test is
`tests/overdue-detection.integration.test.ts`. The SQL boundary tests are
`workspace/integration/local-original/overdue-schedule.test.mjs`. The latter
uses an in-memory PostgreSQL instance. The full integration test can be run
with the isolated harness described in the workspace README.
