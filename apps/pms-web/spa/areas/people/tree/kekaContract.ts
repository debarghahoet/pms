// MERGE: a local mirror of the Keka import's contract shapes, which the server's lane is adding to
// packages/contracts/api/pilot-keka.ts. Once they are there, delete this file and import the same names from
// `@pms/contracts/api` (API-403 is `PILOT_KEKA_ENDPOINTS['API-403']`, with the longer report).
import { Count, EmptyBody, Id, PilotKekaSyncItem, PilotKekaSyncReport, type WsEndpoint } from '@pms/contracts/api';
import { z } from 'zod';

const KekaId = z.string().max(100);
const Name = z.string().max(200);

export const PilotKekaScope = z.strictObject({
  departments: z.array(z.strictObject({ kekaId: KekaId, name: Name, departmentId: Id, working: Count })),
});
export type PilotKekaScope = z.infer<typeof PilotKekaScope>;

export const PilotKekaScopeBody = z.strictObject({ kekaDepartmentIds: z.array(KekaId).max(20) });
export type PilotKekaScopeBody = z.infer<typeof PilotKekaScopeBody>;

export const PilotKekaScopeCounts = z.strictObject({
  kekaId: KekaId,
  name: Name,
  departmentId: Id,
  working: Count,
  members: Count,
  excluded: z.strictObject({ intern: Count, partTime: Count, under3Months: Count }),
  probationFlagDisagrees: Count,
});
export type PilotKekaScopeCounts = z.infer<typeof PilotKekaScopeCounts>;

export const PilotKekaPreviewReport = PilotKekaSyncReport.extend({
  scope: z.array(PilotKekaScopeCounts),
  managersFromOutside: Count,
  choices: z.array(z.strictObject({ kekaId: KekaId, name: Name, working: Count })),
});
export type PilotKekaPreviewReport = z.infer<typeof PilotKekaPreviewReport>;

export const PilotKekaImportResult = z.strictObject({
  created: Count,
  linked: Count,
  updated: Count,
  unchanged: Count,
  review: Count,
  failed: Count,
  items: z.array(PilotKekaSyncItem).max(1000),
  truncated: z.boolean(),
});
export type PilotKekaImportResult = z.infer<typeof PilotKekaImportResult>;

export const KEKA_IMPORT_ENDPOINTS = {
  'API-403': { id: 'API-403', method: 'POST', path: '/api/v1/pilot/org/keka/sync-preview', response: PilotKekaPreviewReport },
  'API-412': { id: 'API-412', method: 'POST', path: '/api/v1/pilot/org/keka/departments', body: PilotKekaScopeBody, response: PilotKekaScope },
  'API-413': { id: 'API-413', method: 'POST', path: '/api/v1/pilot/org/keka/import', body: EmptyBody, response: PilotKekaImportResult },
} as const satisfies Record<string, WsEndpoint>;
