# Release train: deploy as you go

Each finished piece of work (a slice) reaches production within about half an hour of being done, through the same gates every time. There is no single big release at the end.

To expedite a release, follow `expedited-release.md`: the same gates, run side by side, with fixes before the tag.

## The pipeline

| Step | Trigger | What runs | Time |
|---|---|---|---|
| 1. ci | Push to main | `check` (typecheck, eslint, stylelint, dependency rules, unit tests, build, SPA size budget, config check); `e2e` (smoke, accessibility and the layout-shift gate at three widths); `secrets` (gitleaks) | ~10 min |
| 2. deploy-staging | ci passes on main | Staging D1 migrations; the `pms-web-staging` and `pms-jobs` Workers; the Pages front on branch `staging`; the persona sign-in probe; the `@smoke` journey against staging | ~5 min |
| 3. deploy-prod | Tag `vX.Y.Z` pushed on a commit that is on main | Checks that the commit passed ci and was deployed to staging, and that production's address is set; then production D1 migrations, the Workers, the Pages front on `main`, and `@smoke` against production. If the smoke fails, the Worker is rolled back automatically | ~6 min |

Production still deploys only from a tag. Deploying as you go means a tag for every slice, not removing the gate.

## Gates for every slice

Before the push:
1. One agent builds the slice in its own worktree, and the lead merges it. One slice reaches main at a time.
2. `npm run check` passes locally.
3. The changed screens pass `docs/design/ui-standards.md`: its lint and test rules, and the five checks on screenshots.
4. Privacy: the author and tagger are the noreply identity, gitleaks is clean, and the name check is clean.

After staging:
5. The changed screens are opened in a browser on staging, signed in as a persona.

After production:
6. The health check, the sign-in page and the static assets answer. The changed screens are opened in a browser.
7. The Worker's logs are watched for 5 minutes for 5xx responses.
8. The owner gets a short note: what shipped, the version, and anything held back.

## When a check fails

- A test that fails on one screen width, but passes on the other two and on the last runs, may be re-run once. A second failure is a real bug, fixed before anything else ships.
- Anything else that fails stops the train. The fix is the next slice.

## Versions

- Each slice is a patch: v0.1.2, v0.1.3 and so on.
- v0.2.0 is the release in which every screen follows the new standard.
- The tag message says what the slice contains.

## Database changes

- Migrations only add (new tables, new nullable columns), so rolling back code never needs a data rollback.
- A column is removed only in a later release, after no deployed code reads it.
- Production data is real. Before a release with a migration, note the Unix time (`date +%s`). D1's Time Travel is always on and can restore the database to any minute within the last 7 days (Workers Free) or 30 days (Workers Paid): `npx wrangler d1 time-travel restore <database> --timestamp=<unix time>`. A restore overwrites everything written after that minute, so it is the owner's call, and only for a release that damaged data.

## Rolling back

- **Automatic:** deploy-prod rolls back the Worker when the production smoke fails.
- **By hand, for the Worker:** in Cloudflare, Workers → `pms-web` → Deployments → roll back to the previous version. Or push a new patch tag on a fixing commit.
- **By hand, for the front:** in Cloudflare, Pages → `hoet-pms` → Deployments → roll back the production deployment.
- **Data:** restore D1 to just before the release (see "Database changes").

## Slices for the redesign, in order

| Version | Slice | Ships when |
|---|---|---|
| v0.1.2 | The goals hierarchy to any depth, plainer wording, SMTP invitations with the designed email and a test send, manager checks in bulk add | Now: ci and staging have already passed on e08336d |
| v0.1.3 | The design standard and the kit: tokens, Manrope, the type scale, the spacing ladder, ScrollArea, icon roles, state colours, the KPI tile, PeriodPicker, page tabs, FilterSelect, no hover states, the sidebar | The owner approves the direction screenshots |
| v0.1.4 | Home and Goals on the new kit | Gates pass |
| v0.1.5 | Targets and 1:1s | Gates pass |
| v0.1.6 | Feedback, reviews and calibration (the 9-box) | Gates pass |
| v0.1.7 | People, Insights, sign-in and settings | Gates pass |
| v0.2.0 | Walkthrough fixes, the final wording pass, the standards' lint rules fully on, the stress tests, and the SVG export in `ui-screens/` | Gates pass |

Between v0.1.3 and v0.1.7, some screens have the new kit with their old layouts. Each later slice finishes its screens.
