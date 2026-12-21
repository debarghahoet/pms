// Pilot org tree endpoints (API-390 to API-401). Served only when PRODUCT = "pilot".
import { PILOT_KEKA_ENDPOINTS, PILOT_ORG_ENDPOINTS } from '@pms/contracts/api';
import { endpoint, type WsRoute } from '@pms/workspace';
import { assignMember, resetOverride, slashMember } from './assign.ts';
import { listKekaEvents } from './keka.ts';
import { previewKekaSync } from './keka-sync.ts';
import { createPod, deletePod, updatePod } from './pods.ts';
import { createPosition, listPositions, updatePosition } from './positions.ts';
import { readOrgTree } from './tree.ts';

const C = PILOT_ORG_ENDPOINTS;

export const pilotOrgEndpoints: readonly WsRoute[] = [
  endpoint(C['API-390'], (ctx, { query }) => readOrgTree(ctx, query.departmentId)),
  endpoint(C['API-391'], (ctx, { body }) => createPod(ctx, body)),
  endpoint(C['API-392'], (ctx, { params, body }) => updatePod(ctx, params.id, body)),
  endpoint(C['API-393'], (ctx, { params }) => deletePod(ctx, params.id)),
  endpoint(C['API-394'], (ctx, { query }) => listPositions(ctx, query.departmentId, query.includeArchived === 'true')),
  endpoint(C['API-395'], (ctx, { body }) => createPosition(ctx, body)),
  endpoint(C['API-396'], (ctx, { params, body }) => updatePosition(ctx, params.id, body)),
  endpoint(C['API-397'], (ctx, { params, body }) => assignMember(ctx, params.personId, body)),
  endpoint(C['API-398'], (ctx, { params, body }) => resetOverride(ctx, params.personId, body)),
  endpoint(C['API-399'], (ctx, { params }) => slashMember(ctx, params.personId)),
  endpoint(C['API-400'], (ctx, { query }) => listKekaEvents(ctx, query)),
  endpoint(PILOT_KEKA_ENDPOINTS['API-401'], (ctx) => previewKekaSync(ctx)),
];
