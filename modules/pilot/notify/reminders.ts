// The scheduled reminders, #1 to #4 (P12): worked out from the data, made with `notify`'s statements, settled when their condition clears.
// - `runReminders(db, today, now)`: makes the day's reminders, opens again a done one whose condition is unmet again before its deadline
//   (review R1), and keeps each open one's count to the data (R2); how many it made or opened again. Its writes go in batches of
//   REMINDER_ITEMS_PER_BATCH, each item with its email (review D2, D3), within a per-run query budget: the issue rule makes what is left
//   on the next run.
// - `settleAll(db, today, now)`: marks done every reminder whose condition cleared or whose deadline passed, and every self feedback item
//   whose request is no longer open (review P12-ACC-1); makes the item of an open request that has none, without email (review S3); how
//   many it settled.
// - `settleAfterCheckin`, `settleAfterRating` and `settleAfterKpiChange`: called by API-375, API-376 and API-373/374 (modules/pilot/kpis/
//   endpoints.ts) after the write succeeds, to settle what that write cleared (review R5). A failure there is logged by the caller.
// Who owes what is `checkinsOwed` and `ratingOwed` (packages/contracts/api/pilot-periods.ts): nothing here re-implements it. This file adds
// only WHEN a reminder starts (dates.ts) and WHO it goes to. A check-in is owed from the month its cadence applies (`checkinSince`, R3).
// The issue rule (decision 10, binding): a reminder is made by ANY working-day run on or after its trigger date, while its condition is unmet
// and today is on or before its deadline. The dedupe key makes a repeat harmless, which is what moves a weekend date to Monday and
// survives a missed run.
// One item per (manager, rating period) for #1 and #2, per (person, due month) for #3 and #4; `count` is the KPIs it covers, kept to the
// data by every run and settle while the item is open.
import {
  addMonths,
  checkinSince,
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
import { log } from '@pms/platform/log';
import { Budget, JOB_CHUNK_LIMITS } from '@pms/platform/quota';
import type { IsoDate, IsoInstant } from '@pms/platform/time';
import { primaryLine } from '@pms/policy';
import { activePerson, prepare } from '@pms/workspace';
import { monthMadeIn } from '../kpis/months.ts';
import { checkinDueOn, isWorkingDay, lastCallOn, ratingDueOn } from './dates.ts';
import type { NotifyInput } from './item.ts';
import { itemOf, makeStmts, paramsStmt, reopenStmts } from './notify.ts';

/** Items one batch writes (each an INSERT or UPDATE and its email: at most twice as many statements). */
export const REMINDER_ITEMS_PER_BATCH = 40;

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
  readonly checkin_from: string | null;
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
        `SELECT k.id, k.person_id, k.period, k.checkin, k.checkin_from, k.created_at, m.id AS manager_id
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
      for (const owed of checkinsOwed(k.checkin, today, written.get(k.id) ?? [], checkinSince(since, k.checkin_from))) {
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

/** An item that exists for a dedupe key: done or open, and the count it says. */
interface Existing {
  readonly id: string;
  readonly done: boolean;
  readonly count: number;
}

const countOf = (paramsJson: string): number => (JSON.parse(paramsJson) as PilotNotificationParams).count ?? 0;

/** The items that already exist for these dedupe keys, done or not: one query. */
async function existingItems(db: D1Database, keys: readonly string[]): Promise<ReadonlyMap<string, Existing>> {
  if (keys.length === 0) return new Map();
  const rows = (
    await prepare(db, `SELECT id, dedupe_key, done_at, params_json FROM pilot_notification WHERE dedupe_key IN (SELECT value FROM json_each(:keys))`, {
      keys: JSON.stringify(keys),
    }).all<{ id: string; dedupe_key: string; done_at: string | null; params_json: string }>()
  ).results;
  return new Map(rows.map((r) => [r.dedupe_key, { id: r.id, done: r.done_at !== null, count: countOf(r.params_json) }]));
}

/** One item's writes, sent together: `issues` when the first statement's change makes (or opens again) a reminder. */
interface Unit {
  readonly stmts: readonly D1PreparedStatement[];
  readonly issues: boolean;
}

/**
 * Sends the units in batches of REMINDER_ITEMS_PER_BATCH, each batch one query and one transaction (an item and its email together), while
 * the budget has a query left; how many units that issue changed a row. What the budget leaves is made by the next run.
 */
async function writeUnits(db: D1Database, units: readonly Unit[], budget: Budget): Promise<number> {
  let issued = 0;
  let start = 0;
  for (; start < units.length && budget.left().queries > 0; start += REMINDER_ITEMS_PER_BATCH) {
    const chunk = units.slice(start, start + REMINDER_ITEMS_PER_BATCH);
    budget.countQuery();
    const results = await db.batch(chunk.flatMap((u) => u.stmts));
    let at = 0;
    for (const unit of chunk) {
      if (unit.issues && (results[at]?.meta.changes ?? 0) > 0) issued += 1;
      at += unit.stmts.length;
    }
  }
  if (start < units.length) log.info('pilot.notify.reminders_left_for_next_run', { left: units.length - start });
  return issued;
}

/**
 * Makes the reminders due today (working days only; the scheduled run adds "from 09:00 IST"); how many it made or opened again. A wanted
 * reminder that is done (its condition cleared, then came back before the deadline: a KPI reopened, a report moved in) is opened again,
 * unread, and emailed again (review R1); an open one whose count differs from the data is given the data's count (R2). The run reads in
 * three or four queries and writes in batches within JOB_CHUNK_LIMITS (review D2).
 */
export async function runReminders(db: D1Database, today: IsoDate, now: IsoInstant): Promise<number> {
  if (!isWorkingDay(today)) return 0;
  const budget = new Budget(JOB_CHUNK_LIMITS);
  for (let q = 0; q < 4; q += 1) budget.countQuery(); // loadOwed's three reads and existingItems' one
  const wanted = dueToday(await loadOwed(db, today, { ratings: true, checkins: true }), today);
  const have = await existingItems(db, wanted.map((w) => w.dedupeKey)); // a repeated run asks nothing more of the database
  const units: Unit[] = [];
  for (const input of wanted) {
    const found = have.get(input.dedupeKey);
    if (found === undefined) units.push({ stmts: makeStmts(db, itemOf(input), now), issues: true });
    else if (found.done) units.push({ stmts: reopenStmts(db, { ...itemOf(input), id: found.id }, now), issues: true });
    else if (found.count !== (input.params?.count ?? 0)) units.push({ stmts: [paramsStmt(db, found.id, input.params ?? {}, now)], issues: false });
  }
  return writeUnits(db, units, budget);
}

/**
 * Marks done the open reminders (of the kinds in `scope`) whose condition cleared, or whose deadline has passed; how many. An item is still
 * owed when the data says so for its recipient and its period or month; one still owed whose count differs from the data's is given it (R2).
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
  const stillRating = new Map(owed.ratings.map((o) => [ratingKey(o), o.count]));
  const stillCheckin = new Map(owed.checkins.map((o) => [checkinKey(o), o.count]));
  const cleared: string[] = [];
  const recount: D1PreparedStatement[] = [];
  for (const item of items) {
    if (item.due_on !== null && item.due_on < today) {
      cleared.push(item.id); // the deadline passed
      continue;
    }
    const params = JSON.parse(item.params_json) as PilotNotificationParams;
    const count = RATING_KINDS.includes(item.kind)
      ? stillRating.get(`${item.person_id}|${params.periodId ?? ''}`)
      : stillCheckin.get(`${item.person_id}|${params.month ?? ''}`);
    if (count === undefined) cleared.push(item.id);
    else if (count !== (params.count ?? 0)) recount.push(paramsStmt(db, item.id, { ...params, count }, now));
  }
  if (cleared.length === 0 && recount.length === 0) return 0;
  const [settled] = await db.batch([
    prepare(
      db,
      `UPDATE pilot_notification SET done_at = :at, updated_at = :at, version = version + 1
        WHERE done_at IS NULL AND id IN (SELECT value FROM json_each(:ids))`,
      { at: now, ids: JSON.stringify(cleared) },
    ),
    ...recount,
  ]);
  return settled?.meta.changes ?? 0;
}

/**
 * The item of every open self feedback request that has none (review S3): a request asked before the inbox existed, or one whose item the
 * ask failed to make. Dated when it was asked, and SQL only, so no email goes out for it. Migration 0018 runs the same statement once.
 */
export const ASK_ITEMS_REPAIR_SQL = `INSERT INTO pilot_notification (id, person_id, kind, dedupe_key, subject_id, params_json, created_at, updated_at)
SELECT lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-'
         || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
       s.person_id, 'self_feedback_asked', 'sf_asked:' || s.id, s.id, '{}', COALESCE(s.requested_at, s.created_at), COALESCE(s.requested_at, s.created_at)
  FROM pilot_self_feedback s
 WHERE s.state = 'requested' AND NOT EXISTS (SELECT 1 FROM pilot_notification n WHERE n.dedupe_key = 'sf_asked:' || s.id)
ON CONFLICT (dedupe_key) DO NOTHING`;

/**
 * Marks done every reminder whose condition cleared or whose deadline passed, and every self feedback item whose request is no longer open
 * (answered, withdrawn, or cancelled when a reporting line moved: review P12-ACC-1, the net under the write paths' own settle); then makes
 * the item of an open request that has none (S3). How many it settled (the items it made are not counted).
 */
export async function settleAll(db: D1Database, today: IsoDate, now: IsoInstant): Promise<number> {
  const reminders = await settleCleared(db, today, now, { ratings: true, checkins: true });
  const [asked] = await db.batch([
    prepare(
      db,
      `UPDATE pilot_notification SET done_at = :at, updated_at = :at, version = version + 1
        WHERE kind = 'self_feedback_asked' AND done_at IS NULL
          AND EXISTS (SELECT 1 FROM pilot_self_feedback s WHERE s.id = pilot_notification.subject_id AND s.state <> 'requested')`,
      { at: now },
    ),
    prepare(db, ASK_ITEMS_REPAIR_SQL),
  ]);
  return reminders + (asked?.meta.changes ?? 0);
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

/**
 * After a KPI of `personId` is closed, reopened, deleted, or has its period or cadence changed (API-373, API-374; review R5): settles the
 * person's check-in reminders and their current manager's rating reminders that the change cleared, and gives the rest today's counts.
 * Takes the person, not the KPI: after a delete the KPI's row is gone.
 */
export async function settleAfterKpiChange(db: D1Database, personId: string, today: IsoDate, now: IsoInstant): Promise<void> {
  await settleCleared(db, today, now, { personId, ratings: false, checkins: true });
  const line = await prepare(db, `SELECT rl.manager_person_id AS manager_id FROM reporting_line rl WHERE rl.person_id = :p AND ${primaryLine('rl')}`, {
    p: personId,
    today,
  }).first<{ manager_id: string }>();
  if (line !== null) await settleCleared(db, today, now, { managerId: line.manager_id, ratings: true, checkins: false });
}
