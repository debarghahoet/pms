# The KPI-and-feedback pilot (pilot branch only; never merged into main)

A separate, simple site on the same codebase: managers assign written KPIs, people add their own, each month the person
writes a note and the manager rates each KPI on four labels; self feedback runs beside it. Decisions P1 to P8 are in the
owner's pilot plan; this page is for people changing the code.

## The scope flag

| Layer | Flag | Default | Where |
|---|---|---|---|
| Worker | binding `PRODUCT` | absent or empty: the full product | `apps/pms-web/src/routes.ts` (`productOf`, `routeTable`), `app.ts` |
| Browser | build variable `VITE_PRODUCT=pilot` | the full product | `spa/routing/product.ts`, `spa/router.tsx` (`routeTreeFor`), `spa/routing/nav.ts` |

- `PRODUCT = "pilot"` serves health, `/auth/*`, the session, an allowlist of the workspace (`PILOT_WORKSPACE_ENDPOINTS` in
  `modules/workspace/index.ts`: org, preferences, view-as, people) and the pilot's own endpoints. Every other API, and the
  check-in routes, answer 404 like an unknown path.
- Any other value fails closed: every `/api/*` request answers 500 and the log says `config.product_unknown`.
- With no flag the table is exactly the full product's, and the pilot's endpoints answer 404.
- A workspace module added later is **not** on the pilot until it is named in `PILOT_WORKSPACE_ENDPOINTS`.

## Where things are

| What | Where |
|---|---|
| Tables | `db/schema/pilot.ts` (migrations 0006 and 0007): `pilot_kpi`, `pilot_kpi_month`, `pilot_self_feedback`. Each has `version`: every UPDATE sets `version = version + 1` |
| Contracts | `packages/contracts/api/pilot.ts`: API-370 to API-377 (KPIs), API-380 to API-385 (self feedback), paths under `/api/v1/pilot` |
| Server | `modules/pilot/` (not a package: `apps/pms-web` imports `modules/pilot/index.ts` by path); `kpis/` and `self-feedback/` |
| Screens | `spa/areas/kpis` (My KPIs), `spa/areas/pilot-team` (My team, `/team/$personId`), `spa/areas/self-feedback`, and People (the full product's) |
| Levels | `PILOT_LEVELS` in the contracts: Good, Better, Best, Outstanding. The database stores 1 to 4; no number is shown |

Writes are POSTs to sub-paths (`/update`, `/delete`, `/note`, `/rating`), as in the workspace: the registry serves GET and POST only. The
optimistic version is a `version` in an update's body.

## Running it locally

`VITE_PRODUCT=pilot npm run build -- --mode staging`, then `wrangler dev --config apps/pms-web/wrangler.pilot.toml --local --var PRODUCT:pilot`
with local secrets and a local database (`wrangler d1 migrations apply DB --local --config apps/pms-web/wrangler.pilot.toml`). Never `--remote`.
