// Pilot org tree, pods, configurable department-level positions, manual Keka override tracking,
// and Keka ingestion event log (API-390 to API-402). Pilot branch only; never merged into main.
// All exported names start with `Pilot` or `PILOT_` to avoid clashes in contracts' `export *`.
import { z } from 'zod';
import { Count, Id, Instant } from './http.ts';
import { type WsEndpoint } from './ws-org.ts';

export const PILOT_OVERRIDE_FIELDS = ['manager', 'department', 'pod', 'position', 'designation'] as const;
export const PilotOverrideField = z.enum(PILOT_OVERRIDE_FIELDS);
export type PilotOverrideField = z.infer<typeof PilotOverrideField>;

export const PILOT_POSITION_SOURCES = ['app', 'keka'] as const;
export const PilotPositionSource = z.enum(PILOT_POSITION_SOURCES);
export type PilotPositionSource = z.infer<typeof PilotPositionSource>;

export const PILOT_KEKA_EVENT_STATUS = ['applied', 'skipped_override', 'needs_review', 'failed'] as const;
export const PilotKekaEventStatus = z.enum(PILOT_KEKA_EVENT_STATUS);
export type PilotKekaEventStatus = z.infer<typeof PilotKekaEventStatus>;

export const PILOT_POSITION_NAME_MAX = 80;
export const PILOT_POSITION_DESC_MAX = 300;
export const PILOT_OVERRIDE_REASON_MAX = 200;
export const PILOT_POD_NAME_MAX = 120;

export const PilotPositionMetadata = z.record(z.string().min(1).max(40), z.union([z.string().max(200), z.number(), z.boolean(), z.null()]));
export type PilotPositionMetadata = z.infer<typeof PilotPositionMetadata>;

export const PilotPosition = z.strictObject({
  id: Id,
  departmentId: Id,
  name: z.string().min(1).max(PILOT_POSITION_NAME_MAX),
  tier: z.int().min(1).max(20),
  description: z.string().max(PILOT_POSITION_DESC_MAX).nullable(),
  metadata: PilotPositionMetadata,
  archived: z.boolean(),
  assignedCount: Count,
  version: z.int().min(1),
});
export type PilotPosition = z.infer<typeof PilotPosition>;

export const PilotOverrideEntry = z.strictObject({
  field: PilotOverrideField,
  setByName: z.string(),
  setAt: Instant,
  reason: z.string().nullable(),
  kekaValue: z.string().nullable(),
});
export type PilotOverrideEntry = z.infer<typeof PilotOverrideEntry>;

export const PilotOrgUnitNode = z.strictObject({
  id: Id,
  kind: z.enum(['company', 'department', 'pod']),
  name: z.string(),
  parentId: Id.nullable(),
  head: z.strictObject({ id: Id, displayName: z.string() }).nullable(),
  memberCount: Count,
});
export type PilotOrgUnitNode = z.infer<typeof PilotOrgUnitNode>;

export const PilotOrgMemberNode = z.strictObject({
  personId: Id,
  displayName: z.string(),
  workEmail: z.string().optional(),
  designation: z.string().nullable(),
  managerId: Id.nullable(),
  podId: Id.nullable(),
  isDepartmentHead: z.boolean(),
  position: z.strictObject({ id: Id, name: z.string(), tier: z.int().min(1).max(20) }).nullable(),
  overrides: z.array(PilotOverrideEntry),
  directReportCount: Count,
  hasKekaLink: z.boolean(),
  /** In a pod whose head is someone else, but the person's reporting manager is not that head (an override, or Keka put them elsewhere). */
  podHeadMismatch: z.boolean(),
});
export type PilotOrgMemberNode = z.infer<typeof PilotOrgMemberNode>;

export const PilotOrgTreeResponse = z.strictObject({
  companyRoot: PilotOrgUnitNode.nullable(),
  department: PilotOrgUnitNode,
  pods: z.array(PilotOrgUnitNode),
  positions: z.array(PilotPosition),
  members: z.array(PilotOrgMemberNode),
  unassignedIds: z.array(Id),
  canManage: z.boolean(),
});
export type PilotOrgTreeResponse = z.infer<typeof PilotOrgTreeResponse>;

export const PilotOrgSlashResult = z.strictObject({
  slashedPersonId: Id,
  reparentedCount: Count,
  newManagerId: Id.nullable(),
  becameUnassigned: z.boolean(),
  headsCleared: Count,
});
export type PilotOrgSlashResult = z.infer<typeof PilotOrgSlashResult>;

/** One person a slash or a pod removal would move: where their reporting line goes (null: unassigned). */
export const PilotOrgPlanItem = z.strictObject({
  personId: Id,
  displayName: z.string(),
  newManagerId: Id.nullable(),
  newManagerName: z.string().nullable(),
});
export type PilotOrgPlanItem = z.infer<typeof PilotOrgPlanItem>;

/**
 * The dry run of API-399 (kind "person") or API-393 (kind "pod"): what the write would do, from the same plan the write uses,
 * so the counts match. `items` are the people whose reporting line moves; for a pod, `movedMembers` also counts pod memberships
 * that shift up (including people whose manager stays), `movedUnits` the child pods that shift up. `headsCleared` is the
 * unit heads that would be cleared (a person's own, or the pod's).
 */
export const PilotOrgSlashPlan = z.strictObject({
  kind: z.enum(['person', 'pod']),
  subjectId: Id,
  items: z.array(PilotOrgPlanItem),
  shiftedCount: Count,
  unassignedCount: Count,
  headsCleared: Count,
  movedUnits: Count,
  movedMembers: Count,
});
export type PilotOrgSlashPlan = z.infer<typeof PilotOrgSlashPlan>;

export const PilotOrgPodDeleteResult = z.strictObject({
  deletedPodId: Id,
  movedUnits: Count,
  movedMembers: Count,
  targetParentId: Id,
});
export type PilotOrgPodDeleteResult = z.infer<typeof PilotOrgPodDeleteResult>;

export const PilotKekaEventItem = z.strictObject({
  id: Id,
  eventId: z.string(),
  eventType: z.string(),
  hrSystemId: z.string().nullable(),
  status: PilotKekaEventStatus,
  summary: z.string(),
  details: z.record(z.string(), z.unknown()),
  receivedAt: Instant,
  processedAt: Instant.nullable(),
});
export type PilotKekaEventItem = z.infer<typeof PilotKekaEventItem>;

export const PilotIdParams = z.strictObject({ id: Id });
export const PilotPersonIdParams = z.strictObject({ personId: Id });
export const PilotDeptQuery = z.strictObject({ departmentId: Id });
export const PilotPositionsQuery = z.strictObject({
  departmentId: Id,
  includeArchived: z.enum(['true', 'false']).optional(),
});

export const PilotPodCreateBody = z.strictObject({
  departmentId: Id,
  name: z.string().trim().min(1).max(PILOT_POD_NAME_MAX),
  parentUnitId: Id.optional(),
  headPersonId: Id.nullable().optional(),
});

export const PilotPodUpdateBody = z.strictObject({
  name: z.string().trim().min(1).max(PILOT_POD_NAME_MAX).optional(),
  parentUnitId: Id.optional(),
  headPersonId: Id.nullable().optional(),
});

export const PilotPositionCreateBody = z.strictObject({
  departmentId: Id,
  name: z.string().trim().min(1).max(PILOT_POSITION_NAME_MAX),
  tier: z.int().min(1).max(20).default(2),
  description: z.string().trim().max(PILOT_POSITION_DESC_MAX).nullable().optional(),
  metadata: PilotPositionMetadata.optional(),
});

export const PilotPositionUpdateBody = z.strictObject({
  name: z.string().trim().min(1).max(PILOT_POSITION_NAME_MAX).optional(),
  tier: z.int().min(1).max(20).optional(),
  description: z.string().trim().max(PILOT_POSITION_DESC_MAX).nullable().optional(),
  metadata: PilotPositionMetadata.optional(),
  archived: z.boolean().optional(),
  version: z.int().min(1),
});

export const PilotMemberAssignBody = z.strictObject({
  departmentId: Id.nullable().optional(),
  podId: Id.nullable().optional(),
  managerId: Id.nullable().optional(),
  positionId: Id.nullable().optional(),
  designation: z.string().trim().max(120).nullable().optional(),
  overrideReason: z.string().trim().max(PILOT_OVERRIDE_REASON_MAX).optional(),
});

export const PilotOverrideResetBody = z.strictObject({
  field: PilotOverrideField,
  applyKeka: z.boolean().optional(),
});

export const PilotKekaEventsQuery = z.strictObject({
  status: PilotKekaEventStatus.optional(),
  limit: z.string().regex(/^\d{1,3}$/).optional(),
});

/** Why a known person's Google sign-in was refused (AZ-12), as sign-in names it. */
export const PILOT_SIGNIN_PROBLEMS = ['email_mismatch', 'link_not_active', 'identity_ambiguous', 'link_missing'] as const;
export type PilotSigninProblem = (typeof PILOT_SIGNIN_PROBLEMS)[number];

/** API-416 lists at most this many of each. */
export const PILOT_ATTENTION_MAX = 1000;

/** API-416: who cannot sign in yet, and whose sign-in was refused since they last got in. For HR admins only. */
export const PilotSigninAttention = z.strictObject({
  /** People who have not left whose address is not on a company domain. */
  cannotSignIn: z.array(z.strictObject({ personId: Id, name: z.string().max(120), email: z.string().max(254) })).max(PILOT_ATTENTION_MAX),
  cannotSignInTotal: Count,
  /** One per person and reason, the latest first. */
  problems: z.array(z.strictObject({ personId: Id, name: z.string().max(120), reason: z.enum(PILOT_SIGNIN_PROBLEMS), at: Instant })).max(PILOT_ATTENTION_MAX),
  problemsTotal: Count,
});
export type PilotSigninAttention = z.infer<typeof PilotSigninAttention>;

export const PILOT_ORG_ENDPOINTS = {
  'API-390': { id: 'API-390', method: 'GET', path: '/api/v1/pilot/org/tree', query: PilotDeptQuery, response: PilotOrgTreeResponse },
  'API-391': { id: 'API-391', method: 'POST', path: '/api/v1/pilot/org/pods', body: PilotPodCreateBody, response: z.strictObject({ pod: PilotOrgUnitNode }) },
  'API-392': { id: 'API-392', method: 'POST', path: '/api/v1/pilot/org/pods/:id/update', params: PilotIdParams, body: PilotPodUpdateBody, response: z.strictObject({ pod: PilotOrgUnitNode }) },
  'API-393': { id: 'API-393', method: 'POST', path: '/api/v1/pilot/org/pods/:id/delete', params: PilotIdParams, response: PilotOrgPodDeleteResult },
  'API-394': { id: 'API-394', method: 'GET', path: '/api/v1/pilot/org/positions', query: PilotPositionsQuery, response: z.strictObject({ items: z.array(PilotPosition) }) },
  'API-395': { id: 'API-395', method: 'POST', path: '/api/v1/pilot/org/positions', body: PilotPositionCreateBody, response: z.strictObject({ position: PilotPosition }) },
  'API-396': { id: 'API-396', method: 'POST', path: '/api/v1/pilot/org/positions/:id/update', params: PilotIdParams, body: PilotPositionUpdateBody, response: z.strictObject({ position: PilotPosition }) },
  'API-397': { id: 'API-397', method: 'POST', path: '/api/v1/pilot/org/members/:personId/assign', params: PilotPersonIdParams, body: PilotMemberAssignBody, response: z.strictObject({ ok: z.literal(true), overriddenFields: z.array(PilotOverrideField) }) },
  'API-398': { id: 'API-398', method: 'POST', path: '/api/v1/pilot/org/members/:personId/overrides/reset', params: PilotPersonIdParams, body: PilotOverrideResetBody, response: z.strictObject({ ok: z.literal(true), appliedKeka: z.boolean() }) },
  'API-399': { id: 'API-399', method: 'POST', path: '/api/v1/pilot/org/members/:personId/slash', params: PilotPersonIdParams, response: PilotOrgSlashResult },
  'API-401': { id: 'API-401', method: 'GET', path: '/api/v1/pilot/org/members/:personId/slash-plan', params: PilotPersonIdParams, response: PilotOrgSlashPlan },
  'API-402': { id: 'API-402', method: 'GET', path: '/api/v1/pilot/org/pods/:id/delete-plan', params: PilotIdParams, response: PilotOrgSlashPlan },
  'API-400': { id: 'API-400', method: 'GET', path: '/api/v1/pilot/org/keka/events', query: PilotKekaEventsQuery, response: z.strictObject({ items: z.array(PilotKekaEventItem) }) },
  /** Admin only: the sign-in matters that need a look. API-415 (Keka's mismatches) is in pilot-keka.ts. */
  'API-416': { id: 'API-416', method: 'GET', path: '/api/v1/pilot/org/sign-in/attention', response: PilotSigninAttention },
  /** Admin only: unbinds a person's Google account, so their next sign-in binds it again (AZ-12). */
  'API-417': { id: 'API-417', method: 'POST', path: '/api/v1/pilot/org/members/:personId/reset-sign-in', params: PilotPersonIdParams, response: z.strictObject({ ok: z.literal(true) }) },
} as const satisfies Record<string, WsEndpoint>;
