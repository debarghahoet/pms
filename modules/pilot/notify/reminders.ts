// The scheduled reminders, #1 to #4 (P12): worked out from the data, made with `notify`, settled when their condition clears.
// - `runReminders(db, today, now)`: makes the day's reminders; how many it made.
// - `settleAll(db, today, now)`: marks done every reminder whose condition cleared or whose deadline passed; how many it settled.
// - `settleAfterCheckin` and `settleAfterRating`: called by API-375 and API-376 (modules/pilot/kpis/endpoints.ts) after the write succeeds,
//   to settle the reminders that one check-in or one rating cleared. A failure there is logged by the caller, never returned.
// Who owes what is `checkinsOwed` and `ratingOwed` (packages/contracts/api/pilot-periods.ts): nothing here re-implements it. This file adds
// only WHEN a reminder starts (dates.ts) and WHO it goes to.
// The issue rule (decision 10, binding): a reminder is made by ANY working-day run on or after its trigger date, while its condition is unmet
// and today is on or before its deadline. The dedupe key makes a repeat harmless, which is what moves a weekend date to Monday and
// survives a missed run.
// One item per (manager, rating period) for #1 and #2, per (person, due month) for #3 and #4; `count` is the KPIs it covered when it was made.
import {
  addMonths,
  checkinsOwed,
  openRatingPeriods,
  PILOT_NOTIFICATION_KIND,
  PILOT_NOTIFICATION_KINDS,
  PILOT_PERIOD,
  periodOf,
  type PilotCheckinKind,
  type PilotNotificationKind,
  type PilotNotificationParams,
  type PilotPeriodKind,
  ratingOwed,
  ratingWindow,
} from '@pms/contracts/api';
import type { IsoDate, IsoInstant } from '@pms/platform/time';
import { primaryLine } from '@pms/policy';
import { activePerson, prepare } from '@pms/workspace';
import { monthMadeIn } from '../kpis/months.ts';
import { checkinDueOn, isWorkingDay, lastCallOn, ratingDueOn } from './dates.ts';
import type { NotifyInput } from './item.ts';
import { notify } from './notify.ts';

/** The kinds worked out here: the reminders. */
const REMINDER_KINDS = PILOT_NOTIFICATION_KIND.filter((k) => PILOT_NOTIFICATION_KINDS[k].reminder);
const RATING_KINDS: readonly PilotNotificationKind[] = ['rating_due', 'rating_last_call'];
const CHECKIN_KINDS: readonly PilotNotificationKind[] = ['checkin_due', 'checkin_last_call'];

/** A manager's unrated KPIs of one rating period. */
interface OwedRating {
  readonly managerId: string;
  readonly periodId: string;
  readonly deadline: IsoDate;
  readonly count: number;
}

/** A person's unwritten check-ins whose block is due in one month. */
interface OwedCheckin {
  readonly personId: string;
  readonly dueMonth: string;
  readonly deadline: IsoDate;
  readonly count: number;
}

interface Owed {
  readonly ratings: readonly OwedRating[];
  readonly checkins: readonly OwedCheckin[];
}

interface Scope {
  /** Only the KPIs of the people this manager manages directly (the ratings they owe). */
  readonly managerId?: string;
  /** Only this person's KPIs (the check-ins they owe). */
  readonly personId?: string;
  readonly ratings: boolean;
  readonly checkins: boolean;
}

interface KpiRow {
  readonly id: string;
  readonly person_id: string;
  readonly period: PilotPeriodKind;
  readonly checkin: PilotCheckinKind;
  readonly created_at: IsoInstant;
  readonly manager_id: string | null;
}

/**
 * What is owed today: the active KPIs of active people, the manager as the CURRENT primary reporting line says (an inactive manager is
 * none), their ratings for the periods open today and their check-ins for the months a block may still cover. Reads only: three queries.
 */
async function loadOwed(db: D1Database, today: IsoDate, scope: Scope): Promise<Owed> {
  const person = scope.personId === undefined ? '' : ' AND k.person_id = :scopePerson';
  const manager = scope.managerId === undefined ? '' : ' AND m.id = :scopeManager';
  const binds: Record<string, string> = { today };
  if (scope.personId !== undefined) binds.scopePerson = scope.personId;
  if (scope.managerId !== undefined) binds.scopeManager = scope.managerId;
  const kpis =
    (
      await prepare(
        db,
        `SELECT k.id, k.person_id, k.period, k.checkin, k.created_at, m.id AS manager_id
           FROM pilot_kpi k
           JOIN person p ON p.id = k.person_id AND ${activePerson('p')}
           LEFT JOIN reporting_line rl ON rl.person_id = k.person_id AND ${primaryLine('rl')}
           LEFT JOIN person m ON m.id = rl.manager_person_id AND ${activePerson('m')}
          WHERE k.state = 'active'${person}${manager}`,
        binds,
      ).all<KpiRow>()
    ).results;
  if (kpis.length === 0) return { ratings: [], checkins: [] };

  const rated = new Map<string, string[]>();
  if (scope.ratings) {
    const possible = [...new Set(PILOT_PERIOD.flatMap((kind) => openRatingPeriods(kind, today)))];
    const rows = (
      await prepare(
        db,
        `SELECT r.kpi_id, r.period_id FROM pilot_kpi_rating r JOIN pilot_kpi k ON k.id = r.kpi_id
          WHERE k.state = 'active' AND r.period_id IN (SELECT value FROM json_each(:periods))`,
        { periods: JSON.stringify(possible) },
      ).all<{ kpi_id: string; period_id: string }>()
    ).results;
    for (const r of rows) rated.set(r.kpi_id, [...(rated.get(r.kpi_id) ?? []), r.period_id]);
  }
  const written = new Map<string, string[]>();
  if (scope.checkins) {
    // a block due last month starts at most 3 months before it (quarterly): five months back covers every block of the write window
    const since = addMonths(today.slice(0, 7), -5);
    const rows = (
      await prepare(
        db,
        `SELECT m.kpi_id, m.month FROM pilot_kpi_month m JOIN pilot_kpi k ON k.id = m.kpi_id
          WHERE k.state = 'active' AND m.self_ct IS NOT NULL AND m.month >= :since${person}`,
        { since, ...(scope.personId === undefined ? {} : { scopePerson: scope.personId }) },
      ).all<{ kpi_id: string; month: string }>()
    ).results;
    for (const r of rows) written.set(r.kpi_id, [...(written.get(r.kpi_id) ?? []), r.month]);
  }

  const ratings = new Map<string, OwedRating>();
  const checkins = new Map<string, OwedCheckin>();
  for (const k of kpis) {
    const since = monthMadeIn(k.created_at);
    if (scope.ratings && k.manager_id !== null) {
      for (const periodId of ratingOwed(k.period, today, rated.get(k.id) ?? [], since)) {
        const parts = periodOf(periodId);
        if (parts === null) continue;
        const key = `${k.manager_id}|${periodId}`;
        const before = ratings.get(key);
        ratings.set(key, { managerId: k.manager_id, periodId, deadline: ratingWindow(parts).closesOn as IsoDate, count: (before?.count ?? 0) + 1 });
      }
    }
    if (scope.checkins) {
      for (const owed of checkinsOwed(k.checkin, today, written.get(k.id) ?? [], since)) {
        const key = `${k.person_id}|${owed.dueMonth}`;
        const before = checkins.get(key);
        checkins.set(key, { personId: k.person_id, dueMonth: owed.dueMonth, deadline: owed.deadline as IsoDate, count: (before?.count ?? 0) + 1 });
      }
    }
  }
  return { ratings: [...ratings.values()], checkins: [...checkins.values()] };
}

/** What `loadOwed` gives a reminder item to be compared with: `<recipient>|<period or month>`. */
const ratingKey = (o: { managerId: string; periodId: string }): string => `${o.managerId}|${o.periodId}`;
const checkinKey = (o: { personId: string; dueMonth: string }): string => `${o.personId}|${o.dueMonth}`;

/** The reminders the day calls for, given what is owed. The issue rule: a trigger date on or before today (the deadline is not past: owed says so). */
function dueToday(owed: Owed, today: IsoDate): NotifyInput[] {
  const out: NotifyInput[] = [];
  for (const o of owed.ratings) {
    const params: PilotNotificationParams = { count: o.count, periodId: o.periodId };
    const due = ratingDueOn(o.periodId);
    if (due !== null && today >= due) {
      out.push({ personId: o.managerId, kind: 'rating_due', dedupeKey: `rating_due:${o.managerId}:${o.periodId}`, params, dueOn: o.deadline });
    }
    if (today >= lastCallOn(o.deadline) && today <= o.deadline) {
      out.push({ personId: o.managerId, kind: 'rating_last_call', dedupeKey: `rating_last:${o.managerId}:${o.periodId}`, params, dueOn: o.deadline });
    }
  }
  for (const o of owed.checkins) {
    const params: PilotNotificationParams = { count: o.count, month: o.dueMonth };
    if (today >= checkinDueOn(o.dueMonth)) {
      out.push({ personId: o.personId, kind: 'checkin_due', dedupeKey: `checkin_due:${o.personId}:${o.dueMonth}`, params, dueOn: o.deadline });
    }
    if (today >= lastCallOn(o.deadline) && today <= o.deadline) {
      out.push({ personId: o.personId, kind: 'checkin_last_call', dedupeKey: `checkin_last:${o.personId}:${o.dueMonth}`, params, dueOn: o.deadline });
    }
  }
  return out;
}

/** Which of these dedupe keys already have an item (done or not): one query. */
async function existingKeys(db: D1Database, keys: readonly string[]): Promise<ReadonlySet<string>> {
  if (keys.length === 0) return new Set();
  const rows = (
    await prepare(db, `SELECT dedupe_key FROM pilot_notification WHERE dedupe_key IN (SELECT value FROM json_each(:keys))`, { keys: JSON.stringify(keys) }).all<{
      dedupe_key: string;
    }>()
  ).results;
  return new Set(rows.map((r) => r.dedupe_key));
}

/** Makes the reminders due today (working days only; the scheduled run adds "from 09:00 IST"); how many it made. */
export async function runReminders(db: D1Database, today: IsoDate, now: IsoInstant): Promise<number> {
  if (!isWorkingDay(today)) return 0;
  const wanted = dueToday(await loadOwed(db, today, { ratings: true, checkins: true }), today);
  const have = await existingKeys(db, wanted.map((w) => w.dedupeKey)); // a repeated run asks nothing more of the database
  let made = 0;
  for (const input of wanted) {
    if (have.has(input.dedupeKey)) continue;
    if (await notify(db, input, now)) made += 1;
  }
  return made;
}

/**
 * Marks done the open reminders (of the kinds in `scope`) whose condition cleared, or whose deadline has passed; how many.
 * An item is still owed when the data says so for its recipient and its period or month.
 */
async function settleCleared(db: D1Database, today: IsoDate, now: IsoInstant, scope: Scope): Promise<number> {
  const kinds = [...(scope.ratings ? RATING_KINDS : []), ...(scope.checkins ? CHECKIN_KINDS : [])];
  const recipient = scope.personId ?? scope.managerId;
  const items = (
    await prepare(
      db,
      `SELECT id, person_id, kind, due_on, params_json FROM pilot_notification
        WHERE done_at IS NULL AND kind IN (SELECT value FROM json_each(:kinds))${recipient === undefined ? '' : ' AND person_id = :who'}`,
      { kinds: JSON.stringify(kinds.filter((k) => REMINDER_KINDS.includes(k))), ...(recipient === undefined ? {} : { who: recipient }) },
    ).all<{ id: string; person_id: string; kind: PilotNotificationKind; due_on: string | null; params_json: string }>()
  ).results;
  if (items.length === 0) return 0;
  const owed = await loadOwed(db, today, scope);
  const stillRating = new Set(owed.ratings.map(ratingKey));
  const stillCheckin = new Set(owed.checkins.map(checkinKey));
  const cleared: string[] = [];
  for (const item of items) {
    if (item.due_on !== null && item.due_on < today) {
      cleared.push(item.id); // the deadline passed
      continue;
    }
    const params = JSON.parse(item.params_json) as PilotNotificationParams;
    const owes = RATING_KINDS.includes(item.kind)
      ? stillRating.has(`${item.person_id}|${params.periodId ?? ''}`)
      : stillCheckin.has(`${item.person_id}|${params.month ?? ''}`);
    if (!owes) cleared.push(item.id);
  }
  if (cleared.length === 0) return 0;
  const result = await prepare(
    db,
    `UPDATE pilot_notification SET done_at = :at, updated_at = :at, version = version + 1
      WHERE done_at IS NULL AND id IN (SELECT value FROM json_each(:ids))`,
    { at: now, ids: JSON.stringify(cleared) },
  ).run();
  return result.meta.changes ?? 0;
}

/** Marks done every reminder whose condition cleared or whose deadline passed; how many. */
export function settleAll(db: D1Database, today: IsoDate, now: IsoInstant): Promise<number> {
  return settleCleared(db, today, now, { ratings: true, checkins: true });
}

/** After a check-in on `kpiId` (for `month`): settles the person's check-in reminders that it cleared. */
export async function settleAfterCheckin(db: D1Database, kpiId: string, month: string, today: IsoDate, now: IsoInstant): Promise<void> {
  void month; // which block it covered is read from the data: the reminders still owed are worked out afresh
  const row = await prepare(db, 'SELECT person_id FROM pilot_kpi WHERE id = :id', { id: kpiId }).first<{ person_id: string }>();
  if (row === null) return;
  await settleCleared(db, today, now, { personId: row.person_id, ratings: false, checkins: true });
}

/** After a rating of `kpiId` (for `periodId`): settles the manager's rating reminders that it cleared. */
export async function settleAfterRating(db: D1Database, kpiId: string, periodId: string, today: IsoDate, now: IsoInstant): Promise<void> {
  void periodId;
  const row = await prepare(
    db,
    `SELECT rl.manager_person_id AS manager_id FROM pilot_kpi k JOIN reporting_line rl ON rl.person_id = k.person_id AND ${primaryLine('rl')} WHERE k.id = :id`,
    { id: kpiId, today },
  ).first<{ manager_id: string }>();
  if (row === null) return;
  await settleCleared(db, today, now, { managerId: row.manager_id, ratings: true, checkins: false });
}
