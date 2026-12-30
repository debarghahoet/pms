// What a workspace module imports: `import { … } from '../core/index.ts'`. The test kit is not here: tests import
// `../core/testkit.ts` themselves, since it needs the Workers test runtime.
export { activity, ACTIVITY_ACTION_MAX, lineMade, ACTIVITY_SUMMARY_MAX, type WsActivityEntityKind, type WsActivityEvent } from './activity.ts';
export { audit, contentReadAudit, type WsAuditAction, type WsAuditEvent, type WsContentRead } from './audit.ts';
export { isViewOnly, type WsActor, type WsContext } from './context.ts';
export { CHANGED, prepare, type SqlParams, type Stmt, wsAll, wsFirst, wsRead, type WsGuard, type WsRow, type WsWhen, wsWrite } from './db.ts';
export { endpoint, type WsHandler, type WsInput, type WsOutput, type WsRoute } from './endpoint.ts';
export { conflict, forbidden, invalid, notFound } from './errors.ts';
export {
  activePeople,
  activePeopleStmt,
  activePerson,
  allReports,
  CHAIN_UP_SQL,
  departmentOf,
  directReports,
  isActivePerson,
  isAdmin,
  isManagerOf,
  managedAmong,
  managerChain,
  managerOf,
  MAX_CHAIN_DEPTH,
  PEOPLE_LIMIT,
  peopleByIds,
  peopleStmt,
  personById,
  relationTo,
  REPORTS_OF_ME_SQL,
  toPerson,
  type WsRelation,
} from './org.ts';
export { open, openJson, openOrNull, seal, sealJson, type WsSealedAt } from './seal.ts';
export { gradeScale, questionSet, settingStmt, type WsSettingKey } from './settings.ts';
