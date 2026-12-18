// The KPI-and-feedback pilot's server side (docs/dev/pilot.md; pilot branch only, never merged into main). Its tables are
// db/schema/pilot.ts, its contracts packages/contracts/api/pilot.ts. There is no package.json here on purpose: apps/pms-web
// imports this file by its path (as it does db/seed), and the modules below build on `@pms/workspace`'s index.
// Served only where the Worker's PRODUCT is "pilot" (apps/pms-web/src/routes.ts).
import type { WsRoute } from '@pms/workspace';
import { kpisEndpoints } from './kpis/endpoints.ts';
import { selfFeedbackEndpoints } from './self-feedback/endpoints.ts';

/** Every pilot endpoint, each folder's table in turn. */
export const PILOT_ENDPOINTS_SERVED: readonly WsRoute[] = [
  ...kpisEndpoints, // modules/pilot/kpis: API-370 to API-377
  ...selfFeedbackEndpoints, // modules/pilot/self-feedback: API-380 to API-385 (the second builder's folder)
];
