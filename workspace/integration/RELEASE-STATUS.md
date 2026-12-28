# Integration release status

The root `build:cloudflare:production` command builds the original client first,
then writes the redesigned workspace to `client/dist/upfund/`. The original
application remains at `/`. The demo remains a separate Lovable workspace;
its development entry is `/trial` and its data is synthetic.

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

The build was performed without release environment values. A successful
bundle alone does not establish that the deployed workspace can open.
The release configuration described in the README is still needed.

## Outstanding

- Reproduce the complete isolated browser and database journeys on the
  integrated branch. The earlier handoff's results predate these changes.
- Overdue detection now covers disbursed loans before their first payment
  and preserves overdue status after partial payments while past-grace
  instalments remain. See [OVERDUE-OPERATIONS.md](OVERDUE-OPERATIONS.md).
  The original collector-report overdue-day test was previously reported
  failing and remains a separate outstanding check.
- Review the reported overdue, partial-payment, unpaid-interest, write-off,
  returning-borrower evidence and reconciliation limitations with the owner
  and accountant. No financial rules were changed in this integration.
- Confirm the current database version, backup and deployment configuration
  through the existing release process before a production release.
- Simultaneous staff activity, representative load and real-device journeys
  remain unverified.

No production deployment or migration was performed by this work.
