# Integration release status

The root `build:cloudflare:production` command builds the original client first,
then writes the redesigned workspace to `client/dist/upfund/`. The original
application remains at `/` for people already signed in; anyone else is sent to
the one sign-in screen at `/upfund/`. The demo is a third build at `/demo/`, with
invented data only.

Install the workspace's locked dependencies before building. CI installs them
in its workspace dependency step. For a local build, run
`npm exec --yes --package=bun@1.5.0 -- bun install --frozen-lockfile --ignore-scripts`
from `workspace/`.

## Local verification

- Root server and client TypeScript checks passed.
- Regenerated the root pnpm lockfile with pnpm 10.26.1 to match the existing
  peer-install setting. A frozen, lockfile-only check then passed.
- Workspace TypeScript check passed.
- Root `npm run build:cloudflare:production` passed and produced both
  `client/dist/index.html` and `client/dist/upfund/index.html`.
- Workspace native API, adapter, lists and trial tests passed, 93/93.
- Original schedule and stage-2 engine tests passed, 9/9.
- The local run used Node 26.13.0. The original project declares Node 20–21;
  repeat the release build on the supported runtime before publishing.

The build takes its public sign-in settings from `wrangler.jsonc`
(`scripts/release-env.mjs`), so nothing has to be filled in by hand. Google
sign-in still needs the live address allowed in Firebase; see the README.

## Outstanding

- Reproduce the complete isolated browser and database journeys on the
  integrated branch. The earlier handoff's results predate these changes.
- Overdue detection now covers disbursed loans before their first payment
  and preserves overdue status after partial payments while past-grace
  instalments remain. See [OVERDUE-OPERATIONS.md](OVERDUE-OPERATIONS.md).
  The collector-report integration checks passed in a focused local rerun.
- Loan completion now requires all scheduled instalments to be paid. Write-offs
  post outstanding principal to an explicitly selected, classified expense or
  credit-balance allowance account. Historical unposted write-offs are not
  automatically corrected. The accountant must reconcile historical balances
  and approve the account mapping and allowance treatment before release.
- Existing completed loans with unpaid interest require a reviewed correction
  plan. The change does not reopen or rewrite historical loans.
- Review returning-borrower evidence and reconciliation limitations.
- Confirm the current database version, backup and deployment configuration
  through the existing release process before a production release.
- Simultaneous staff activity, representative load and real-device journeys
  remain unverified.

The public health endpoint and both entry URLs returned HTTP 200 during the latest check. This does not verify live schema, balances, login or scheduled execution. No production deployment or migration was performed by this work.
