// Public interface of the audit module (08 §2.1, WI-LL-10). Other code imports only this file.
// Spine, layer 2: imports platform only. Statements go into the caller's BatchPlan (§5.0, LL-01):
// a write's events into `audit`, after its changes; a content read's event beside the read (LL-27).
export { AUDIT_ACTIONS, type AuditAction, isAuditAction } from './engine/actions.ts';
export { type AuditDetails, DETAIL_KEYS, type DetailKey, type DetailValue } from './engine/details.ts';
export type { AuditActor, AuditContext, AuditDecision, AuditEvent, AuditResource, Dedupe, ReadDedupe } from './engine/event.ts';
export { type AuditWhen, auditInsert, auditWrite } from './dal/events.ts';
export { personRefInserts } from './dal/personRef.ts';
// JOB-19 for pms-jobs (§9.6): the dispatcher commits a chunk's guard and writes with the run's cursor.
export { AUDIT_DIGEST_JOB, type AuditDigestChunk, auditDigestChunk } from './jobs.ts';
