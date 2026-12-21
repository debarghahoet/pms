// Making, settling and purging inbox items (P12; contracts packages/contracts/api/pilot-notify.ts; table `pilot_notification`). The
// write paths (in a request) and the scheduled run (no request) share these, so they take the database itself, not a request's context.
// - `notify` makes an item once: the dedupe key is unique and the INSERT does nothing on a clash, so a repeated or retried run, or a
//   repeated write, makes nothing new. A kind that emails is queued for email (email.ts) only when the item is new.
// - `settle` marks an item done when its condition clears (version + 1, as every UPDATE on a pilot table).
// - `purgeOld` deletes items older than PILOT_NOTIFICATION_KEEP_DAYS (decision 12).
// - Done is also worked out on read: a reminder whose deadline has passed is done without `done_at` (`isDone`, `NOT_DONE_SQL`). GETs never write.
import { PILOT_NOTIFICATION_KEEP_DAYS, PILOT_NOTIFICATION_KIND, PILOT_NOTIFICATION_KINDS, PilotNotificationParams, type PilotNotificationKind } from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import { addMs, type IsoInstant } from '@pms/platform/time';
import { prepare } from '@pms/workspace';
import { queueEmailFor } from './email.ts';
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

/** Makes the item unless one with its dedupe key exists; true when it made one. A new item of a kind that emails is queued for email. */
export async function notify(db: D1Database, input: NotifyInput, now: IsoInstant): Promise<boolean> {
  const params = PilotNotificationParams.parse(input.params ?? {}); // numbers and ids only: anything else is a bug here, not a stored string
  const item: NotifyItem = {
    id: uuid(),
    personId: input.personId,
    kind: input.kind,
    dedupeKey: input.dedupeKey,
    subjectId: input.subjectId ?? null,
    params,
    dueOn: input.dueOn ?? null,
  };
  const result = await prepare(
    db,
    `INSERT INTO pilot_notification (id, person_id, kind, dedupe_key, subject_id, params_json, due_on, created_at, updated_at)
     VALUES (:id, :person, :kind, :key, :subject, :params, :due, :at, :at)
     ON CONFLICT (dedupe_key) DO NOTHING`,
    { id: item.id, person: item.personId, kind: item.kind, key: item.dedupeKey, subject: item.subjectId, params: JSON.stringify(params), due: item.dueOn, at: now },
  ).run();
  const made = (result.meta.changes ?? 0) > 0;
  if (made && PILOT_NOTIFICATION_KINDS[item.kind].email) await queueEmailFor(db, item, now);
  return made;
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

/** Deletes the items made more than PILOT_NOTIFICATION_KEEP_DAYS days before `now`; how many it deleted. */
export async function purgeOld(db: D1Database, now: IsoInstant): Promise<number> {
  const before = addMs(now, -PILOT_NOTIFICATION_KEEP_DAYS * DAY_MS);
  const result = await prepare(db, 'DELETE FROM pilot_notification WHERE created_at < :before', { before }).run();
  return result.meta.changes ?? 0;
}
