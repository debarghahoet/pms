// ws_activity: a thing's change log, one short plain line a change ("Changed the due date"). `activity()` returns the
// statement for `wsWrite`'s `changes`, so the change and its line commit together. It is what people read on the
// thing's page; the audit event (`audit()`) is the separate record of who wrote which rows. A summary never holds
// sealed content: say that a note changed, not what it says.
import type { WS_ACTIVITY_ENTITY_KIND } from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import type { WsContext } from './context.ts';
import { prepare, type Stmt, type WsWhen } from './db.ts';

export type WsActivityEntityKind = (typeof WS_ACTIVITY_ENTITY_KIND)[number];

/** `ws_activity.summary` holds at most this many characters; `activity()` cuts a longer one. */
export const ACTIVITY_SUMMARY_MAX = 300;
/** `ws_activity.action` holds 1 to this many characters. */
export const ACTIVITY_ACTION_MAX = 40;

export interface WsActivityEvent {
  /** What the line is about: the table's name without `ws_`, such as `objective`. */
  readonly entityKind: WsActivityEntityKind;
  /** That thing's id. */
  readonly entityId: string;
  /** A short machine name for the kind of change, 1 to 40 characters, such as `created` or `status_changed`. */
  readonly action: string;
  /** One plain sentence for the page's history, at most 300 characters. Never sealed content. */
  readonly summary: string;
  /** The line's id, when later statements of the same batch need to wait on the line having been made. */
  readonly id?: string;
}

/**
 * The statement that adds one change-log line by the signed-in person at `ctx.now`:
 * `wsWrite(ctx, [update, activity(ctx, { entityKind: 'objective', entityId: id, action: 'status_changed', summary })], { audit })`.
 * With `when` (such as `CHANGED`, right after the UPDATE it records) the line is made only if the condition holds.
 */
export function activity(ctx: WsContext, event: WsActivityEvent, when?: WsWhen): Stmt {
  if (event.action.length < 1 || event.action.length > ACTIVITY_ACTION_MAX) throw new Error(`activity: action must be 1 to ${ACTIVITY_ACTION_MAX} characters`);
  return prepare(
    ctx.db,
    `INSERT INTO ws_activity (id, entity_kind, entity_id, actor_person_id, action, summary, created_at)
     ${when === undefined ? 'VALUES (:id, :kind, :entity, :actor, :action, :summary, :at)' : `SELECT :id, :kind, :entity, :actor, :action, :summary, :at WHERE ${when.sql}`}`,
    {
      id: event.id ?? uuid(),
      kind: event.entityKind,
      entity: event.entityId,
      actor: ctx.actor.personId,
      action: event.action,
      // by code point, as SQLite's length() counts, so a cut never splits a character
      summary: [...event.summary].slice(0, ACTIVITY_SUMMARY_MAX).join(''),
      at: ctx.now,
      ...when?.params,
    },
  );
}

/**
 * The condition for a statement that rides on a change: the line `lineId` was made in this batch. Make the line with
 * `activity(ctx, { id: lineId, ... }, CHANGED)` straight after the UPDATE it records: it exists only if the UPDATE matched a
 * row, so a later statement (the audit event, a follow-on INSERT) that waits on it never runs for a write that lost a race,
 * whatever statements stand in between.
 */
export function lineMade(lineId: string): WsWhen {
  return { sql: 'EXISTS (SELECT 1 FROM ws_activity lg WHERE lg.id = :lgActivity)', params: { lgActivity: lineId } };
}
