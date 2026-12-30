// The audit event of a workspace write (08 §3.12): who did what to which rows, never the content. `audit()` returns
// statements for `wsWrite`'s `audit` list, so the change and its event commit together. Details are the names of the
// changed fields only: values, titles and free text never go in an audit event (AZ-103).
import { type AuditAction, auditInsert } from '@pms/audit';
import type { Stmt } from '@pms/platform/db';
import type { WsContext } from './context.ts';
import type { WsWhen } from './db.ts';

/** The workspace's action names in the audit allow-list (modules/outputs/audit/engine/actions.ts). */
export type WsAuditAction = Extract<
  AuditAction,
  | 'people.add'
  | 'people.update'
  | 'people.role'
  | 'people.invite'
  | 'objective.write'
  | 'key_result.write'
  | 'target.write'
  | 'meeting.write'
  | 'feedback.write'
  | 'feedback.release'
  | 'review.write'
  | 'review.publish'
  | 'workspace.setting'
  | 'pilot.kpi.write'
  | 'pilot.kpi_month.write'
  | 'pilot.self_feedback.write'
  | 'pilot.org.pod.write'
  | 'pilot.org.position.write'
  | 'pilot.org.member.assign'
  | 'pilot.org.override.reset'
  | 'pilot.org.slash'
  | 'pilot.keka.ingest'
>;

export interface WsAuditEvent {
  readonly action: WsAuditAction;
  /** The table written, such as `ws_objective`. */
  readonly resource: string;
  /** The ids of the rows written, at most 100. */
  readonly ids: readonly string[];
  /** Whose things these are, when they are one person's. */
  readonly subjectPersonId?: string;
  /** How the actor was allowed: `self`, `manager` or `admin`. */
  readonly basis?: 'self' | 'manager' | 'admin';
  /** The names of the fields changed, never their values. */
  readonly fields?: readonly string[];
}

/**
 * The statements (one) that record `event`, for `wsWrite(ctx, changes, { audit: audit(ctx, event) })`. With `when` (such
 * as `CHANGED`, for a write whose UPDATE came last) the event is made only if the condition holds, so a write that
 * matched nothing leaves no event.
 */
export function audit(ctx: WsContext, event: WsAuditEvent, when?: WsWhen): Stmt[] {
  const ref = ctx.actor.personRef;
  return [
    auditInsert(
      ctx.db,
      {
        at: ctx.now,
        // Every person gets a person_ref when they are created. One without it is recorded as the system acting,
        // with the request's id, so the write is never lost for want of a reference.
        actor: ref === null ? { type: 'system' } : { type: 'person', ref },
        context: ctx.request,
        action: event.action,
        resource: { type: event.resource, ids: [...event.ids] },
        ...(event.subjectPersonId === undefined ? {} : { subjectPersonId: event.subjectPersonId }),
        ...(event.basis === undefined ? {} : { basis: event.basis }),
        ...(event.fields === undefined ? {} : { details: { fields: [...event.fields] } }),
      },
      { kind: 'none' },
      when,
    ),
  ];
}

/** A content read to record: whose content, which kinds, how the reader may see it, and the reader when an admin is viewing as someone. */
export interface WsContentRead {
  readonly subjectPersonId: string;
  /** Lower snake case, one event each: `pilot_kpi_note`, `pilot_self_feedback`, … */
  readonly kinds: readonly string[];
  readonly basis: 'admin' | 'chain' | 'view_as';
}

/**
 * The statements that record a content read (D71): one event for each kind, keyed by reader, subject, kind and IST day, so
 * a repeat the same day writes nothing. Under view-as the reader is the admin, never the person they are viewing as. Run
 * them (`wsWrite(ctx, [], { audit })`) before the content is answered, so content never leaves without its event.
 */
export function contentReadAudit(ctx: WsContext, read: WsContentRead): Stmt[] {
  const ref = ctx.viewAs?.adminPersonRef ?? ctx.actor.personRef;
  return read.kinds.map((kind) =>
    auditInsert(
      ctx.db,
      {
        at: ctx.now,
        // without a reference there is no day key to hold: the system is recorded, every time
        actor: ref === null ? { type: 'system' } : { type: 'person', ref },
        context: ctx.request,
        action: 'pilot.content.view',
        resource: { type: kind, ids: [read.subjectPersonId] },
        subjectPersonId: read.subjectPersonId,
        basis: read.basis,
      },
      { kind: 'read', mode: ref === null ? 'per_request' : 'participant_day' },
    ),
  );
}
