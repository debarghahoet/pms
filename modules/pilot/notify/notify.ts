// Making, settling and purging inbox items (P12; contracts packages/contracts/api/pilot-notify.ts; table `pilot_notification`). The
// write paths (in a request) and the scheduled run (no request) share these, so they take the database itself, not a request's context.
// - `notify` makes an item once: the dedupe key is unique and the INSERT does nothing on a clash, so a repeated or retried run, or a
//   repeated write, makes nothing new. A kind that emails is queued for email (email.ts) only when the item is new, in the SAME batch as
//   the item (review D3): both are made or neither is, so a failed queue leaves no item behind that a later run would skip.
// - `makeStmts`, `reopenStmts` and `paramsStmt` are the same writes as statements, for a caller that sends many in one batch (the reminders).
// - `settle` marks an item done when its condition clears (version + 1, as every UPDATE on a pilot table).
// - `purgeOld` deletes items older than PILOT_NOTIFICATION_KEEP_DAYS (decision 12) once they are done or read (review D6); an open
//   self feedback request's item stays while the request is open.
// - Done is also worked out on read: a reminder whose deadline has passed is done without `done_at` (`isDone`, `NOT_DONE_SQL`). GETs never write.
import { PILOT_NOTIFICATION_KEEP_DAYS, PILOT_NOTIFICATION_KIND, PILOT_NOTIFICATION_KINDS, PilotNotificationParams, type PilotNotificationKind } from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import { addMs, type IsoInstant, istDate } from '@pms/platform/time';
import { prepare } from '@pms/workspace';
import { emailStmtFor } from './email.ts';
import type { NotifyInput, NotifyItem } from './item.ts';

export type { NotifyInput, NotifyItem, PilotNotifyEnv } from './item.ts';

const DAY_MS = 86_400_000;

/** The kinds that are reminders, as an SQL list: `('rating_due','rating_last_call',…)`. The values are the contracts' own literals. */
const REMINDER_KINDS_SQL = `(${PILOT_NOTIFICATION_KIND.filter((k) => PILOT_NOTIFICATION_KINDS[k].reminder)
  .map((k) => `'${k}'`)
  .join(',')})`;

/**
 * The SQL condition "not done", for a query that binds `:today` (an IST date): `done_at` is not set, and it is not a reminder whose
 * deadline has passed. Unread is `read_at IS NULL AND ${NOT_DONE_SQL}`. Columns unqualified: use it on `pilot_notification` alone.
 */
export const NOT_DONE_SQL = `(done_at IS NULL AND NOT (kind IN ${REMINDER_KINDS_SQL} AND due_on IS NOT NULL AND due_on < :today))`;

/** Whether an item reads as done on `today` (IST): its condition cleared, or it is a reminder past its deadline. */
export function isDone(item: { readonly kind: PilotNotificationKind; readonly doneAt: string | null; readonly dueOn: string | null }, today: string): boolean {
  if (item.doneAt !== null) return true;
  return PILOT_NOTIFICATION_KINDS[item.kind].reminder && item.dueOn !== null && item.dueOn < today;
}

/** The item `input` describes, with a new id. Its params are numbers and ids only: anything else is a bug here, not a stored string. */
export function itemOf(input: NotifyInput): NotifyItem {
  return {
    id: uuid(),
    personId: input.personId,
    kind: input.kind,
    dedupeKey: input.dedupeKey,
    subjectId: input.subjectId ?? null,
    params: PilotNotificationParams.parse(input.params ?? {}),
    dueOn: input.dueOn ?? null,
  };
}

/**
 * The statements that make `item` unless its dedupe key exists, and queue its email if its kind emails: the INSERT first (its result says
 * whether it made the row), then the email, which queues only if that INSERT made the item. Send them in ONE batch.
 */
export function makeStmts(db: D1Database, item: NotifyItem, now: IsoInstant): D1PreparedStatement[] {
  const insert = prepare(
    db,
    `INSERT INTO pilot_notification (id, person_id, kind, dedupe_key, subject_id, params_json, due_on, created_at, updated_at)
     VALUES (:id, :person, :kind, :key, :subject, :params, :due, :at, :at)
     ON CONFLICT (dedupe_key) DO NOTHING`,
    { id: item.id, person: item.personId, kind: item.kind, key: item.dedupeKey, subject: item.subjectId, params: JSON.stringify(item.params), due: item.dueOn, at: now },
  );
  const email = emailStmtFor(db, item, now, { ifItemWritten: true });
  return email === null ? [insert] : [insert, email];
}

/**
 * The statements that open again the done item `item.id` (its condition is unmet again before its deadline, review R1): not done and not
 * read, with today's numbers; then its email, queued only if the item was reopened by this batch. The UPDATE first, as in `makeStmts`.
 */
export function reopenStmts(db: D1Database, item: NotifyItem, now: IsoInstant): D1PreparedStatement[] {
  const reopen = prepare(
    db,
    `UPDATE pilot_notification SET done_at = NULL, read_at = NULL, params_json = :params, due_on = :due, updated_at = :at, version = version + 1
      WHERE id = :id AND done_at IS NOT NULL`,
    { id: item.id, params: JSON.stringify(item.params), due: item.dueOn, at: now },
  );
  const email = emailStmtFor(db, item, now, { ifItemWritten: true });
  return email === null ? [reopen] : [reopen, email];
}

/** The statement that gives the open item `id` today's numbers (a count that went up or down since it was made, review R2). */
export function paramsStmt(db: D1Database, id: string, params: PilotNotificationParams, now: IsoInstant): D1PreparedStatement {
  return prepare(
    db,
    `UPDATE pilot_notification SET params_json = :params, updated_at = :at, version = version + 1 WHERE id = :id AND done_at IS NULL AND params_json <> :params`,
    { id, params: JSON.stringify(PilotNotificationParams.parse(params)), at: now },
  );
}

/** Makes the item unless one with its dedupe key exists; true when it made one. A new item of a kind that emails is queued for email in the same batch. */
export async function notify(db: D1Database, input: NotifyInput, now: IsoInstant): Promise<boolean> {
  const [made] = await db.batch(makeStmts(db, itemOf(input), now));
  return (made?.meta.changes ?? 0) > 0;
}

/** Marks the item with this dedupe key done, if it exists and is not done yet; true when it changed one. */
export async function settle(db: D1Database, dedupeKey: string, now: IsoInstant): Promise<boolean> {
  const result = await prepare(
    db,
    `UPDATE pilot_notification SET done_at = :at, updated_at = :at, version = version + 1 WHERE dedupe_key = :key AND done_at IS NULL`,
    { key: dedupeKey, at: now },
  ).run();
  return (result.meta.changes ?? 0) > 0;
}

/**
 * Deletes the items made more than PILOT_NOTIFICATION_KEEP_DAYS days before `now` that are done (as `NOT_DONE_SQL` reads it on that IST
 * day) or read (review D6); how many it deleted. An open item stays, and so does the item of a self feedback request that is still open,
 * read or not: it is the request's only prompt in the inbox, and the run would only make it again (reminders.ts, `settleAll`).
 */
export async function purgeOld(db: D1Database, now: IsoInstant): Promise<number> {
  const before = addMs(now, -PILOT_NOTIFICATION_KEEP_DAYS * DAY_MS);
  const result = await prepare(
    db,
    `DELETE FROM pilot_notification
      WHERE created_at < :before AND (read_at IS NOT NULL OR NOT ${NOT_DONE_SQL})
        AND NOT (kind = 'self_feedback_asked' AND done_at IS NULL
                 AND EXISTS (SELECT 1 FROM pilot_self_feedback s WHERE s.id = pilot_notification.subject_id AND s.state = 'requested'))`,
    { before, today: istDate(now) },
  ).run();
  return result.meta.changes ?? 0;
}
