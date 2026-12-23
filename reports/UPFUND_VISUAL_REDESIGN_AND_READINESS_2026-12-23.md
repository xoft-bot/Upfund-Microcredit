# Upfund visual redesign and deployment readiness

## Decision

The first redesign pass keeps the existing routes, role boundaries, Firebase identity flow, queue APIs, offline collection queue, and accounting behavior. It changes the navigation shell, Overview composition, Clients header/table treatment, and Applications header/table treatment.

The product is not yet ready for unrestricted live field-data testing. The visual changes are appropriate for a preview build after checks, but the known functional release gaps remain: offline client/application drafts, personal Firebase UID mapping, custom-domain validation, representative load testing, real-device offline validation, institution-approved accounting mappings, and independently reproduced full-suite execution.

## Implemented visual system

### Palette tokens

| Token | Hex | Usage |
|---|---:|---|
| `--up-navy` | `#102A43` | App chrome, headings, control-room surfaces, high-trust emphasis |
| `--up-navy-deep` | `#071D2B` | High-contrast navigation and hero surfaces |
| `--up-teal` | `#087F8C` | Primary actions, active navigation, links, focused controls |
| `--up-teal-dark` | `#06616B` | Hover and pressed teal states |
| `--up-mint` | `#D8F3E8` | Healthy, posted, synced, approved states |
| `--up-amber` | `#F6C453` | Due soon, pending, attention states |
| `--up-coral` | `#C94B4B` | Overdue, rejected, failed, exception states |
| `--up-canvas` | `#F5F7FA` | Application background |
| `--up-surface` | `#FFFFFF` | Cards, forms, tables |
| `--up-ink` | `#172B3A` | Main text |
| `--up-muted` | `#607487` | Supporting text and metadata |
| `--up-line` | `#D9E2EC` | Borders and separators |

The redesign uses solid fills. No gradient is required for the shell, KPI cards, or queue surfaces.

### Implemented selectors and responsive behaviour

Tokens are declared on `.app-shell` in `client/src/shell.css`. Core surfaces consume the token variables there; Overview and queue component rules in `client/src/styles.css` repeat the palette values directly and should stay aligned with the table above.

| Screen/component | Selectors and exact treatment | Responsive behaviour |
|---|---|---|
| App frame | `.app-shell` sets canvas `#F5F7FA`, ink `#172B3A`, muted `#607487`, line `#D9E2EC`, and aliases the older `--sh-*` shell variables to the new palette. | Shell content shrinks to the viewport; body minimum width is 320px. |
| Top bar | `.topbar` is 64px high, deep navy `#071D2B`, 22px horizontal padding; status uses mint text and a green online dot; offline uses coral tint. | Existing shell media rules compact/hide utility items on narrow widths; the drawer button opens navigation. |
| Navigation | `.sidebar` is 240px wide in navy `#102A43`; `.nav-link` has 11px × 12px padding and 8px radius; active links are teal `#087F8C`; badges are amber `#F6C453`. | Collector/officer also get a mobile bottom bar, with teal active state. |
| Overview and lending headers | `.ac-hero`, `.queue-hero`: white surface, 1px line border, 12px radius, 24px × 26px padding and restrained navy shadow. Headings use navy and responsive `clamp()` sizing. | At 720px, header content stacks and padding becomes 20px. |
| Primary/secondary actions | `.primary-button`: teal with white text, dark teal `#06616B` hover. `.secondary-button`: white with teal border, mint `#D8F3E8` hover. | Existing controls retain minimum touch target height; action rows wrap. |
| KPI cards | `.ac-kpi`, `.queue-summary-card`: white surface, 1px `#D9E2EC` border, 10px radius, 4px semantic top rule, tabular figures. Teal is default; mint, amber, coral and navy indicate the card’s meaning. | Overview KPI grid is 4 columns, 2 columns below 1080px, 1 below 520px. Queue summaries become 2 columns below 720px and 1 below 520px. |
| Work cards and tables | `.ac-card`, `.ql-scroll`, `.ql-table`: white surfaces, compact 12–14px table cell padding, uppercase muted headers, teal record links, pale hover fill. Status pills use mint/amber/coral meanings. | Queue table uses semantic stacked rows at 640px; filters wrap and stay full-width on phones. |
| Empty states | `.empty-state` in queue screens: white, dashed border, centered explanatory text; zero remains distinct from loading (`…`) and unavailable (`–`). | Padding reduces with the single-column page layout. |
| Focus | `.app-shell :focus-visible` uses teal outline with existing outline width/offset. | Keyboard focus remains visible at all breakpoints. |

### Component mapping

| Component | Primary treatment | State treatment |
|---|---|---|
| Navigation rail | Midnight navy/deep navy with teal active item | Teal active indicator, muted inactive labels, count badges |
| Top utility bar | White surface with thin border | Backend status remains visible; focus uses teal outline |
| Primary button | Upfund teal with white text | Dark teal hover, reduced opacity when disabled |
| Secondary button | White surface with navy/teal border | Pale mint hover surface |
| KPI card | White surface, solid semantic top rule | Teal, mint, amber, coral, or navy variants |
| Work queue card | White surface with structured number, label, and hint | Teal highlight when work is waiting |
| Dense table | White surface, compact rows, strong headers | Subtle hover, semantic status pills |
| Empty state | Bordered white panel with explanatory copy | No fabricated values |
| Mobile bottom bar | White surface with teal active state | Preserved for collector and officer roles |

### Layout rules

- 8px spacing rhythm.
- 240px desktop navigation rail.
- 12px card radius and 8px control radius.
- 1px borders provide most elevation.
- Shadows are restrained and used only to separate floating surfaces.
- KPI values are large and tabular.
- Tables retain horizontal scrolling on small screens and stack semantically where already supported.

## Screen changes

### Overview

The Overview now uses a stronger operational hero, a live-workspace context label, a refresh action, and four role-safe KPI cards:

- Applications in review.
- Due today.
- Overdue loans.
- Pending reconciliation.

Values are read from existing queue-count data. No financial figures are fabricated.

Existing action cards remain available below the KPI strip under a clearer “Next actions” section.

### Clients

The Clients screen receives the new lending-workspace header and a total-clients summary figure derived from the loaded result total. Existing search, import, create, pagination, and record links remain unchanged.

### Applications

The Applications screen receives the new lending-workspace header and summary figures for in-review, approved, drafts, and rejected queues. Existing queue tabs, date filters, search, creation flow, pagination, and record links remain unchanged.

## What this redesign does not claim

The visual pass does not add missing backend figures such as portfolio outstanding, cash position, PAR30, PAR60, or PAR90 unless the existing reporting APIs already provide them. Those metrics should be added in a later data-backed reporting pass, not represented with placeholders that look like real numbers.

The visual pass does not implement offline client/application drafts. The current service worker and collection/payment queue should not be described as a complete offline lending workflow.

## Readiness assessment

| Area | Status | Evidence / next step |
|---|---|---|
| Shell and visual consistency | Implemented in preview/deployed source | Solid navy/teal tokens and responsive shell, Overview, Clients and Applications styles are in `client/src/shell.css` and `client/src/styles.css`; live visual/device review remains open |
| Overview KPI display | Implemented | Uses existing role-scoped queue-count API values only |
| Clients and Applications layout | Implemented | Shared dense-table and KPI treatment; underlying data contracts unchanged |
| Auth and role identity | Previously verified | Server-resolved identity and current admin route behavior were verified live |
| Backend health | Previously verified | Live Worker health reported HTTP 200 with database up |
| Service-worker asset | Previously verified | `/sw.js` loaded and contained the expected cache strategy |
| Full test suite | Verified locally | 44 test files, 254 passed, 0 failed, 0 skipped against the isolated local PostgreSQL database on 2026-12-23 |
| Offline client/application drafts | Missing | Product gap remains open |
| Real-device offline validation | Unverified | Required before field rollout |
| Personal Firebase UID | Unmapped | Required for personal-account access |
| Custom domain/DNS | Unverified | Required if the custom domain is part of launch scope |
| Load testing | Not performed | Required before representative concurrent field use |
| Accounting mappings | Not institution-approved | Required before relying on financial statements for production decisions |

## Code audit findings

- The route declarations, role navigation and queue names were cross-checked. The route, queue, and offline workflow test suites passed. The link scan found one stale `/workspace` classic-view link in placeholder code; `canAccess` meant it was never rendered, but the dead link and check have now been removed.
- The two in-page anchors used by reporting screens have matching target IDs. Record, queue, create, import, and role-specific navigation destinations resolve to declared routes or deliberate role guards.
- No `console.error`, `console.warn`, or `console.debug` calls exist in client screen code. The client emits explicitly masked `console.info` PWA telemetry; this is expected diagnostic output. Server-side error/warning logging is intentional.
- The successful production build and lint/typecheck checks found no source errors. A live browser-console and viewport sweep was not available in this audit, so “no console errors on every browser/device” is not claimed; perform that check in the field-validation sequence below.

## Step-by-step live field-data testing plan

1. **Choose the environment and data boundary.** Confirm that the target is the beta/test project and read-only inspect its project identity, migration ledger, existing users, and borrower/loan data. Do not use real borrower data until the institution has approved the environment, access, retention, and consent requirements.
2. **Validate the login and role boundary.** Sign in with the existing beta administrator test identity; confirm server-resolved role, branch selection, sign-out, expired-token behavior, and that changing browser storage cannot change the displayed or API-authorized role. Then smoke-test manager, officer, collector, accountant, marketing, and client identities using the locally held test credentials, without sharing them.
3. **Validate a synthetic lending lifecycle.** In an isolated branch, use synthetic clients to test create/search/import, draft application, KYC/risk evidence, independent maker-checker approval, disbursement, schedule, payment/receipt, reconciliation, reversal, and report totals. Compare each persisted ledger and audit record with expected outcomes. Do not use a real customer for this phase.
4. **Approve financial configuration.** Have the institution approve loan product terms and chart-of-accounts mappings, then test balanced postings, reversals, closed-period protection, and statements against a worked example. Until signed off, keep live financial decisions out of the pilot.
5. **Run mobile and offline checks on supported devices.** Install the PWA, sign in, record a test collection offline, restart the app, restore connectivity, and verify a single server posting and receipt. Test expiry, retry, conflict, duplicate prevention, device/user switching, and accessible recovery. Client/application offline drafts are not implemented; test and label them as unavailable until a dependency-aware draft sync path is built and verified.
6. **Exercise recovery and monitoring.** Rehearse backup/restore in the isolated environment. Watch server health, payment idempotency, reconciliation, audit trails, and sanitized error telemetry during the run. Define an abort and rollback owner before field staff use the build.
7. **Set and run a representative load test.** Obtain expected concurrent staff, branches, daily collections, peak burst, and acceptable latency/error targets from the institution. Run against isolated synthetic data, report p50/p95/p99 latency, throughput, failures, and database saturation.
8. **Authorize a limited field pilot.** Only after the previous gates pass, approve the exact branches/users/date range and data-handling process, start with a small cohort, review daily exceptions and reconcile totals, then expand only after written signoff.

## Deployment recommendation

Use the redesign in local preview and controlled authenticated review first. Do not deploy it as a final field-data release until the existing release gaps are explicitly accepted or closed, especially offline draft support, real-device offline validation, accounting approval, and full test execution.
