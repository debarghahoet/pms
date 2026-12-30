// Pilot org tree endpoints (API-390 to API-402), the Keka preview (API-403), event replay (API-404), the pilot's departments (API-412), import (API-413), open mismatches (API-415) and the sign-in matters (API-416, API-417). Served only when PRODUCT = "pilot".
import { PILOT_KEKA_ENDPOINTS, PILOT_ORG_ENDPOINTS } from '@pms/contracts/api';
import { endpoint, type WsRoute } from '@pms/workspace';
import { assignMember, resetOverride, slashMember, slashPlan } from './assign.ts';
import { readSigninAttention, resetSignIn } from './identity.ts';
import { listKekaEvents, replayKekaEvent } from './keka.ts';
import { importKekaPeople } from './keka-import.ts';
import { listKekaMismatches } from './keka-mismatch.ts';
import { setPilotDepartments } from './keka-scope.ts';
import { previewKekaSync } from './keka-sync.ts';
import { createPod, deletePod, podRemovalPlan, updatePod } from './pods.ts';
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
  endpoint(C['API-401'], (ctx, { params }) => slashPlan(ctx, params.personId)),
  endpoint(C['API-402'], (ctx, { params }) => podRemovalPlan(ctx, params.id)),
  endpoint(C['API-416'], (ctx) => readSigninAttention(ctx)),
  endpoint(C['API-417'], (ctx, { params }) => resetSignIn(ctx, params.personId)),
  endpoint(PILOT_KEKA_ENDPOINTS['API-403'], (ctx) => previewKekaSync(ctx)),
  endpoint(PILOT_KEKA_ENDPOINTS['API-404'], (ctx, { params }) => replayKekaEvent(ctx, params.id)),
  endpoint(PILOT_KEKA_ENDPOINTS['API-412'], (ctx, { body }) => setPilotDepartments(ctx, body)),
  endpoint(PILOT_KEKA_ENDPOINTS['API-413'], (ctx) => importKekaPeople(ctx)),
  endpoint(PILOT_KEKA_ENDPOINTS['API-415'], (ctx) => listKekaMismatches(ctx)),
];
