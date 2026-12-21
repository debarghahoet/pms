// The scheduled reminders (P12) on a database as production starts, synthetic people only: each of the four kinds, the dates they start on
// (weekends, deadlines, month ends, a leap year), the issue rule (a weekend date waits for Monday; nothing after the deadline), the check-in
// cadences, dedupe, and settling (after a write, in the run, past the deadline). Who owes what is the contracts' rule; these tests check that
// the reminders use it.
import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PilotCheckinKind, PilotPeriodKind } from '@pms/contracts/api';
import { uuid } from '@pms/platform/ids';
import type { IsoDate, IsoInstant } from '@pms/platform/time';
import type { PilotNotificationList, PilotNotifyRunResult } from '@pms/contracts/api';
import { addLine, addPerson, call, createTestOrg, rows, type TestOrg, type TestPerson } from '../../workspace/core/testkit.ts';
import { notifyEndpoints } from './endpoints.ts';
import { MIGRATIONS } from '../../../db/test-migrations.ts';
import { inboxRoutes } from './inbox.ts';
import { ASK_ITEMS_REPAIR_SQL, REMINDER_ITEMS_PER_BATCH, runReminders, settleAfterCheckin, settleAfterRating, settleAll } from './reminders.ts';

let org: TestOrg;
beforeAll(async () => {
  org = await createTestOrg();
});

const day = (iso: string) => iso as IsoDate;
/** 10:00 IST on a date. */
const tenAm = (iso: string) => `${iso}T04:30:00.000Z` as IsoInstant;
const run = (iso: string) => runReminders(env.DB, day(iso), tenAm(iso));
const settleOn = (iso: string) => settleAll(env.DB, day(iso), tenAm(iso));

interface KpiSpec {
  readonly period?: PilotPeriodKind;
  readonly checkin?: PilotCheckinKind;
  readonly madeOn?: string;
  readonly state?: 'active' | 'closed';
  /** The month its cadence applies from (`checkin_from`); none stored unless said. */
  readonly checkinFrom?: string;
}

/** An own KPI of `person`, made on `madeOn` (2026-10-01 unless said): monthly for both ratings and check-ins unless said. */
async function kpi(person: TestPerson, spec: KpiSpec = {}): Promise<string> {
  const id = uuid();
  const at = `${spec.madeOn ?? '2026-10-01'}T04:30:00.000Z`;
  const closed = spec.state === 'closed';
  await env.DB.prepare(
    `INSERT INTO pilot_kpi (id, person_id, origin, created_by, title, state, period, checkin, checkin_from, closed_at, created_at, updated_at)
     VALUES (?1, ?2, 'own', ?2, 'A KPI', ?3, ?4, ?5, ?6, ?7, ?8, ?8)`,
  )
    .bind(id, person.id, spec.state ?? 'active', spec.period ?? 'monthly', spec.checkin ?? 'monthly', spec.checkinFrom ?? null, closed ? at : null, at)
    .run();
  return id;
}
const write = (kpiId: string, month: string) =>
  env.DB.prepare(`INSERT INTO pilot_kpi_month (kpi_id, month, self_ct, self_at, created_at, updated_at) VALUES (?1, ?2, 'v1.x', ?3, ?3, ?3)`)
    .bind(kpiId, month, `${month}-15T04:30:00.000Z`)
    .run();
const rate = (kpiId: string, periodId: string, by: TestPerson) =>
  env.DB.prepare(`INSERT INTO pilot_kpi_rating (kpi_id, period_id, level, rated_by, rated_at, created_at, updated_at) VALUES (?1, ?2, 3, ?3, ?4, ?4, ?4)`)
    .bind(kpiId, periodId, by.id, '2026-12-10T04:30:00.000Z')
    .run();

interface Item {
  readonly kind: string;
  readonly person_id: string;
  readonly dedupe_key: string;
  readonly due_on: string | null;
  readonly params_json: string;
  readonly done_at: string | null;
}
const items = () => rows<Item>(`SELECT kind, person_id, dedupe_key, due_on, params_json, done_at FROM pilot_notification WHERE kind <> 'self_feedback_asked' ORDER BY dedupe_key`);
const byKey = (a: Pick<Item, 'dedupe_key'>, b: Pick<Item, 'dedupe_key'>): number => (a.dedupe_key < b.dedupe_key ? -1 : a.dedupe_key > b.dedupe_key ? 1 : 0);
const keys = async () => (await items()).map((i) => i.dedupe_key);

const A1 = () => org.reportA1;
const A2 = () => org.reportA2;
const B1 = () => org.reportB1;
const MGR = () => org.managerA;

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM pilot_notification'),
    env.DB.prepare('DELETE FROM pilot_kpi_month'),
    env.DB.prepare('DELETE FROM pilot_kpi_rating'),
    env.DB.prepare('DELETE FROM pilot_kpi'),
    env.DB.prepare(`DELETE FROM notification WHERE template_key IN ('PLT-01','PLT-02')`), // the pilot's email outbox (email.ts)
    env.DB.prepare('DELETE FROM pilot_self_feedback'),
  ]);
});

describe('#1 rating due and #3 check-in due', () => {
  it('makes the manager one item per period and each person one per due month, on a working day after the trigger (Monday 21 December)', async () => {
    await kpi(A1());
    await kpi(A2());
    await kpi(B1(), { period: 'quarterly', checkin: 'quarterly' }); // Q4 ends this month: nothing is due yet
    expect(await run('2026-12-21')).toBe(3);
    expect(await items()).toEqual(
      [
        { kind: 'checkin_due', person_id: A1().id, dedupe_key: `checkin_due:${A1().id}:2026-11`, due_on: '2026-12-31', params_json: '{"count":1,"month":"2026-11"}', done_at: null },
        { kind: 'checkin_due', person_id: A2().id, dedupe_key: `checkin_due:${A2().id}:2026-11`, due_on: '2026-12-31', params_json: '{"count":1,"month":"2026-11"}', done_at: null },
        { kind: 'rating_due', person_id: MGR().id, dedupe_key: `rating_due:${MGR().id}:2026-11`, due_on: '2026-12-31', params_json: '{"count":2,"periodId":"2026-11"}', done_at: null },
      ].sort(byKey),
    );
  });

  it('makes each once: a second run makes nothing, and an item settled while its condition is met is not made again', async () => {
    const k = await kpi(A1());
    expect(await run('2026-12-21')).toBe(2);
    expect(await run('2026-12-21')).toBe(0);
    expect(await run('2026-12-22')).toBe(0);
    await rate(k, '2026-11', MGR());
    await write(k, '2026-11');
    expect(await settleOn('2026-12-22')).toBe(2);
    expect(await run('2026-12-23')).toBe(0);
    expect(await items()).toHaveLength(2);
  });

  it('R1: opens a settled item again, unread and emailed again, when its condition is unmet again before the deadline', async () => {
    const k = await kpi(A1());
    expect(await run('2026-12-21')).toBe(2);
    await rate(k, '2026-11', MGR());
    await settleAfterRating(env.DB, k, '2026-11', day('2026-12-21'), tenAm('2026-12-21'));
    await env.DB.prepare(`UPDATE pilot_notification SET read_at = ?1, version = version + 1 WHERE kind = 'rating_due'`).bind(tenAm('2026-12-21')).run();
    const key = `rating_due:${MGR().id}:2026-11`;
    const itemRow = () => rows<{ done_at: string | null; read_at: string | null; params_json: string }>('SELECT done_at, read_at, params_json FROM pilot_notification WHERE dedupe_key = ?1', key);
    expect((await itemRow())[0]?.done_at).toBe(tenAm('2026-12-21'));
    await kpi(A2()); // a report's KPI that owes November too (a KPI reopened, or a report moved in, is the same to the rule)
    expect(await run('2026-12-22')).toBe(2); // the manager's item opened again, and the new KPI's person's check-in made
    expect(await itemRow()).toEqual([{ done_at: null, read_at: null, params_json: '{"count":1,"periodId":"2026-11"}' }]);
    const email = await rows<{ params_json: string }>(`SELECT params_json FROM notification WHERE natural_key = ?1`, `pilot-reminders:${MGR().id}:2026-12-22`);
    expect(email.map((e) => (JSON.parse(e.params_json) as { items: { kind: string }[] }).items.map((i) => i.kind))).toEqual([['rating_due']]);
    expect(await run('2026-12-22')).toBe(0); // open now: nothing more, and no second email
    expect(await rows(`SELECT 1 FROM notification WHERE natural_key = ?1`, `pilot-reminders:${MGR().id}:2026-12-22`)).toHaveLength(1);
  });

  it('R2: keeps the count to the data while the item is open: a rating lowers it, a newly owed KPI raises it, and the last call agrees', async () => {
    const k1 = await kpi(A1());
    await kpi(A2());
    await run('2026-12-21');
    const countOf = async (key: string) => (await rows<{ params_json: string }>('SELECT params_json FROM pilot_notification WHERE dedupe_key = ?1', key))[0]?.params_json;
    const due = `rating_due:${MGR().id}:2026-11`;
    expect(await countOf(due)).toBe('{"count":2,"periodId":"2026-11"}');
    await rate(k1, '2026-11', MGR());
    await settleAfterRating(env.DB, k1, '2026-11', day('2026-12-21'), tenAm('2026-12-21'));
    expect(await countOf(due)).toBe('{"count":1,"periodId":"2026-11"}'); // still owed, one KPI fewer
    await kpi(A1());
    await kpi(A1());
    expect(await run('2026-12-22')).toBe(0); // nothing new is made: the open item is given the new count
    expect(await countOf(due)).toBe('{"count":3,"periodId":"2026-11"}');
    await rate(k1, '2026-12', MGR()); // another period changes nothing here
    expect(await settleOn('2026-12-23')).toBe(0);
    expect(await countOf(due)).toBe('{"count":3,"periodId":"2026-11"}');
    await run('2026-12-25');
    expect(await countOf(`rating_last:${MGR().id}:2026-11`)).toBe(await countOf(due));
  });

  it('counts only the KPIs still owed: one rated and one written leave the other', async () => {
    const one = await kpi(A1());
    await kpi(A1());
    await kpi(A2());
    await rate(one, '2026-11', MGR());
    await write(one, '2026-11');
    await run('2026-12-21');
    const all = await items();
    expect(all.find((i) => i.kind === 'rating_due')?.params_json).toBe('{"count":2,"periodId":"2026-11"}');
    expect(all.find((i) => i.dedupe_key === `checkin_due:${A1().id}:2026-11`)?.params_json).toBe('{"count":1,"month":"2026-11"}');
  });

  it('makes one rating item per period, quarterly ones from the 1st of the month after the quarter (Monday 4 January)', async () => {
    await kpi(A1());
    await kpi(A2(), { period: 'quarterly' });
    expect(await run('2027-01-04')).toBe(4); // two ratings, and each person's December check-in (the 25th passed)
    const ratings = (await items()).filter((i) => i.kind === 'rating_due');
    expect(ratings.map((i) => [i.dedupe_key, i.due_on, i.params_json])).toEqual([
      [`rating_due:${MGR().id}:2026-12`, '2027-01-31', '{"count":1,"periodId":"2026-12"}'],
      [`rating_due:${MGR().id}:2026-Q4`, '2027-01-31', '{"count":1,"periodId":"2026-Q4"}'],
    ]);
  });

  it('leaves out what is not owed: a closed KPI, a period that ended before the KPI was made, an inactive person, an inactive manager', async () => {
    await kpi(A1(), { state: 'closed' });
    await kpi(A2(), { madeOn: '2026-12-02' }); // November ended before it was made
    const gone = await addPerson('Leaver A', { managerId: MGR().id, status: 'exited' });
    await kpi(gone);
    const orphanManager = await addPerson('Suspended Manager A', { suspended: true });
    const orphan = await addPerson('Orphan A', { managerId: orphanManager.id });
    await kpi(orphan);
    await run('2026-12-21');
    expect(await keys()).toEqual([`checkin_due:${orphan.id}:2026-11`]); // the person's check-in is still asked for; nobody is there to rate
  });

  it('follows the reporting line as it is now: the new manager is asked, the old one is not', async () => {
    const moved = await addPerson('Moved Report A');
    await addLine(moved.id, MGR().id, { validTo: '2026-12-01' });
    await addLine(moved.id, org.managerB.id, { validFrom: '2026-12-01' });
    await kpi(moved);
    await run('2026-12-21');
    expect(await keys()).toContain(`rating_due:${org.managerB.id}:2026-11`);
    expect(await keys()).not.toContain(`rating_due:${MGR().id}:2026-11`);
  });
});

describe('#2 rating last call and #4 check-in last call', () => {
  it('start 5 days before the deadline, on the Friday when that is a weekend (31 December: the 26th is a Saturday, so Friday 25 December)', async () => {
    await kpi(A1());
    expect(await run('2026-12-24')).toBe(2); // the due items only
    expect(await run('2026-12-25')).toBe(3); // the two last calls, and December's check-in (the 25th)
    const all = await items();
    expect(all.filter((i) => i.kind.endsWith('last_call')).map((i) => [i.kind, i.due_on])).toEqual([
      ['checkin_last_call', '2026-12-31'],
      ['rating_last_call', '2026-12-31'],
    ]);
    expect(await keys()).toContain(`rating_last:${MGR().id}:2026-11`);
    expect(await keys()).toContain(`checkin_last:${A1().id}:2026-11`);
  });

  it('are made once the date has come even if the due item was never made, and on the last day itself (Thursday 31 December)', async () => {
    await kpi(A1());
    expect(await run('2026-12-31')).toBe(5); // November: due and last call, for the rating and the check-in; December's check-in due
  });

  it('count a leap year: a January check-in is due to 29 February 2028, its last call is Thursday 24 February', async () => {
    await kpi(A1(), { madeOn: '2027-12-01' });
    expect(await run('2028-02-23')).toBe(2);
    expect(await keys()).toEqual([`checkin_due:${A1().id}:2028-01`, `rating_due:${MGR().id}:2028-01`].sort());
    expect(await run('2028-02-24')).toBe(2);
    const last = (await items()).filter((i) => i.kind.endsWith('last_call'));
    expect(last.map((i) => i.due_on)).toEqual(['2028-02-29', '2028-02-29']);
  });

  it('never come after the deadline: on 1 January the November reminders are over and only December starts', async () => {
    await kpi(A1());
    expect(await run('2027-01-01')).toBe(2);
    expect(await keys()).toEqual([`checkin_due:${A1().id}:2026-12`, `rating_due:${MGR().id}:2026-12`].sort());
  });

  it('are not made on a weekend, nor before their date', async () => {
    await kpi(A1());
    await run('2026-12-24');
    expect(await run('2026-12-26')).toBe(0); // Saturday
    expect(await run('2026-12-27')).toBe(0); // Sunday
    expect((await items()).filter((i) => i.kind.endsWith('last_call'))).toEqual([]);
  });
});

describe('the issue rule: a trigger on a weekend waits for Monday', () => {
  it('makes nothing on a weekend, and a due date that fell on one is made on Monday (25 October 2026 is a Sunday)', async () => {
    await kpi(A1());
    expect(await run('2026-10-23')).toBe(0); // Friday: before the 25th
    expect(await run('2026-10-24')).toBe(0); // Saturday
    expect(await run('2026-10-25')).toBe(0); // Sunday, the 25th itself
    expect(await run('2026-10-26')).toBe(1);
    expect(await keys()).toEqual([`checkin_due:${A1().id}:2026-10`]);
  });

  it('makes a reminder on any working day after its date while it is unmet, so a missed run is made up (Wednesday 30 December)', async () => {
    await kpi(A1());
    expect(await run('2026-12-30')).toBe(5); // November's four, and December's check-in
  });
});

describe('check-in cadences', () => {
  it('asks for a bimonthly check-in in the last month of its block, and a check-in written in any month of the block counts', async () => {
    await kpi(A1(), { madeOn: '2026-09-01', checkin: 'bimonthly' });
    const covered = await kpi(A2(), { madeOn: '2026-09-01', checkin: 'bimonthly' });
    await write(covered, '2026-09'); // the first month of the Sep to Oct block
    // Monday: the block whose due month is October. (The test organisation's reporting lines start on 9 December, so no manager is asked yet.)
    expect(await run('2026-11-02')).toBe(1);
    const checkins = (await items()).filter((i) => i.kind === 'checkin_due');
    expect(checkins.map((i) => [i.person_id, i.dedupe_key.endsWith(':2026-10'), i.due_on])).toEqual([[A1().id, true, '2026-11-30']]);
  });

  it('asks for a quarterly check-in in the last month of the quarter (Monday 28 December: the block October to December)', async () => {
    await kpi(A1(), { checkin: 'quarterly' });
    const covered = await kpi(A2(), { checkin: 'quarterly' });
    await write(covered, '2026-11');
    await run('2026-12-28');
    const checkins = (await items()).filter((i) => i.kind.startsWith('checkin'));
    expect(checkins.map((i) => [i.person_id, i.kind, i.dedupe_key.endsWith(':2026-12'), i.due_on])).toEqual([[A1().id, 'checkin_due', true, '2027-01-31']]);
  });

  it('never asks for a check-in outside the due months, though one may be written', async () => {
    await kpi(A1(), { checkin: 'quarterly' });
    await run('2026-11-30'); // Monday, a month before the quarter's due month
    expect((await items()).filter((i) => i.kind.startsWith('checkin'))).toEqual([]);
  });

  it('puts the KPIs of different cadences with one due month in one item', async () => {
    await kpi(A1(), { checkin: 'monthly' });
    await kpi(A1(), { checkin: 'quarterly' });
    await run('2026-12-28'); // December is due for both
    const december = (await items()).find((i) => i.dedupe_key === `checkin_due:${A1().id}:2026-12`);
    expect(december?.params_json).toBe('{"count":2,"month":"2026-12"}');
  });
});

describe('settling', () => {
  const settledOf = async () => (await items()).filter((i) => i.done_at !== null).map((i) => i.dedupe_key).sort();

  it('settles a person\'s check-in reminder when their last owed check-in is written, not before', async () => {
    const k1 = await kpi(A1());
    const k2 = await kpi(A1());
    await kpi(A2());
    await run('2026-12-21');
    await write(k1, '2026-11');
    await settleAfterCheckin(env.DB, k1, '2026-11', day('2026-12-21'), tenAm('2026-12-21'));
    expect(await settledOf()).toEqual([]); // k2 is still owed
    await write(k2, '2026-11');
    await settleAfterCheckin(env.DB, k2, '2026-11', day('2026-12-21'), tenAm('2026-12-21'));
    expect(await settledOf()).toEqual([`checkin_due:${A1().id}:2026-11`]); // not A2's, not the manager's rating
    const done = await rows<{ done_at: string; version: number }>('SELECT done_at, version FROM pilot_notification WHERE dedupe_key = ?1', `checkin_due:${A1().id}:2026-11`);
    expect(done).toEqual([{ done_at: tenAm('2026-12-21'), version: 3 }]); // the first check-in took its count to 1 (review R2), the second settled it
  });

  it('settles the manager\'s rating reminder when the last KPI of the period is rated', async () => {
    const k1 = await kpi(A1());
    const k2 = await kpi(A2());
    await run('2026-12-21');
    await rate(k1, '2026-11', MGR());
    await settleAfterRating(env.DB, k1, '2026-11', day('2026-12-21'), tenAm('2026-12-21'));
    expect(await settledOf()).toEqual([]);
    await rate(k2, '2026-11', MGR());
    await settleAfterRating(env.DB, k2, '2026-11', day('2026-12-21'), tenAm('2026-12-21'));
    expect(await settledOf()).toEqual([`rating_due:${MGR().id}:2026-11`]);
  });

  it('settles in the run what cleared without a hook, and everything past its deadline, and nothing else', async () => {
    const k1 = await kpi(A1());
    await run('2026-12-21');
    expect(await settleOn('2026-12-22')).toBe(0); // still owed
    await write(k1, '2026-11');
    expect(await settleOn('2026-12-22')).toBe(1); // the check-in; the rating is still owed
    expect(await settledOf()).toEqual([`checkin_due:${A1().id}:2026-11`]);
    expect(await settleOn('2027-01-04')).toBe(1); // the rating's deadline (31 December) has passed
    expect(await settledOf()).toHaveLength(2);
    expect(await settleOn('2027-01-04')).toBe(0);
  });

  it('settles the old manager\'s item when the KPI moves to a new manager', async () => {
    const mover = await addPerson('Mover Report A');
    await addLine(mover.id, MGR().id, { validTo: '2026-12-22' });
    await addLine(mover.id, org.managerB.id, { validFrom: '2026-12-22' });
    await kpi(mover);
    await run('2026-12-21');
    expect(await keys()).toContain(`rating_due:${MGR().id}:2026-11`);
    expect(await settleOn('2026-12-22')).toBe(1);
    expect(await settledOf()).toEqual([`rating_due:${MGR().id}:2026-11`]);
  });
});

describe('R3: a cadence applies from the month it is set (`checkin_from`)', () => {
  it('asks nothing for a month that was never due under the new cadence: quarterly with October written, monthly from December', async () => {
    const k = await kpi(A1(), { madeOn: '2026-07-01', checkin: 'monthly', checkinFrom: '2026-12' });
    await write(k, '2026-10');
    await run('2026-12-28'); // Monday after the 25th: December is due
    expect((await items()).filter((i) => i.kind.startsWith('checkin')).map((i) => i.dedupe_key)).toEqual([`checkin_due:${A1().id}:2026-12`]);
  });

  it("settles the old cadence's open item and asks nothing for a block that began before the change: monthly to every 2 months in December", async () => {
    const k = await kpi(A1(), { madeOn: '2026-07-01' });
    await run('2026-12-15');
    expect(await keys()).toContain(`checkin_due:${A1().id}:2026-11`);
    await env.DB.prepare(`UPDATE pilot_kpi SET checkin = 'bimonthly', checkin_from = '2026-12', version = version + 1 WHERE id = ?1`).bind(k).run();
    expect(await settleOn('2026-12-16')).toBe(1);
    await run('2026-12-28');
    expect((await items()).filter((i) => i.kind.startsWith('checkin') && i.done_at === null)).toEqual([]);
    await run('2027-02-25'); // the next whole block, Jan–Feb
    expect(await keys()).toContain(`checkin_due:${A1().id}:2027-02`);
  });
});

describe('the self feedback items: repaired and settled by the run', () => {
  const ask = async (person: TestPerson, by: TestPerson, state = 'requested') => {
    const id = uuid();
    await env.DB.prepare(
      `INSERT INTO pilot_self_feedback (id, person_id, requested_by, requested_at, state, answers_ct, submitted_at, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?4, ?4)`,
    )
      .bind(id, person.id, by.id, '2026-12-01T05:30:00.000Z', state, state === 'submitted' ? 'v1.x' : null, state === 'submitted' ? '2026-12-02T05:30:00.000Z' : null)
      .run();
    return id;
  };
  const asked = () => rows<{ dedupe_key: string; person_id: string; subject_id: string; created_at: string; done_at: string | null }>(
    `SELECT dedupe_key, person_id, subject_id, created_at, done_at FROM pilot_notification WHERE kind = 'self_feedback_asked' ORDER BY dedupe_key`,
  );

  it('S3: makes the item of an open request that has none, dated when it was asked, with no email, once; the inbox shows it', async () => {
    const open = await ask(A1(), MGR());
    await ask(A2(), MGR(), 'submitted');
    expect(await settleOn('2026-12-21')).toBe(0); // made, not settled
    expect(await asked()).toEqual([{ dedupe_key: `sf_asked:${open}`, person_id: A1().id, subject_id: open, created_at: '2026-12-01T05:30:00.000Z', done_at: null }]);
    expect(await rows(`SELECT 1 FROM notification WHERE template_key = 'PLT-02'`)).toEqual([]);
    expect(await settleOn('2026-12-21')).toBe(0);
    expect(await asked()).toHaveLength(1);
    const inbox = await call<PilotNotificationList>(inboxRoutes, 'API-405', await org.ctx(A1()));
    expect(inbox.items.map((i) => [i.kind, i.href, i.done])).toEqual([['self_feedback_asked', '/self-feedback', false]]);
  });

  it('S3: migration 0018 backfills with the same statement as the run', async () => {
    const step = MIGRATIONS.find((m) => m.name.startsWith('0018_'))?.queries.find((q) => q.includes("'sf_asked:'"));
    const squash = (sql: string) => sql.replace(/--[^\n]*\n/g, '').replace(/\s+/g, ' ').replace(/;\s*$/, '').trim();
    expect(step === undefined ? '' : squash(step)).toBe(squash(ASK_ITEMS_REPAIR_SQL));
    const open = await ask(B1(), org.managerB);
    await env.DB.prepare(step ?? '').run();
    expect((await asked()).map((i) => i.dedupe_key)).toEqual([`sf_asked:${open}`]);
    const [row] = await rows<{ id: string }>(`SELECT id FROM pilot_notification WHERE dedupe_key = ?1`, `sf_asked:${open}`);
    expect(row?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('P12-ACC-1: settles the item of a request that is no longer open (cancelled when a line moved), and keeps an open one', async () => {
    const gone = await ask(A1(), MGR());
    const open = await ask(A2(), MGR());
    await settleOn('2026-12-21'); // both items made
    await env.DB.prepare(`UPDATE pilot_self_feedback SET state = 'cancelled', version = version + 1 WHERE id = ?1`).bind(gone).run();
    expect(await settleOn('2026-12-22')).toBe(1);
    const done = new Map((await asked()).map((i) => [i.subject_id, i.done_at !== null]));
    expect([done.get(gone), done.get(open)]).toEqual([true, false]);
    expect(await settleOn('2026-12-22')).toBe(0);
  });
});

describe('D2: the run writes in batches', () => {
  it('makes many items in a handful of round trips, each item with its email, and all of them', async () => {
    const people: TestPerson[] = [];
    for (let i = 0; i < 45; i += 1) people.push(await addPerson(`Batch Report ${String(i).padStart(2, '0')}`, { managerId: org.managerB.id }));
    for (const p of people) await kpi(p);
    const proto = Object.getPrototypeOf(env.DB.prepare('SELECT 1')) as Record<'run' | 'all' | 'first' | 'raw', (...a: unknown[]) => unknown>;
    const spies = [vi.spyOn(env.DB, 'batch'), ...(['run', 'all', 'first', 'raw'] as const).map((m) => vi.spyOn(proto, m))];
    try {
      expect(await run('2026-12-21')).toBe(46); // 45 check-in items and the manager's one rating item
    } finally {
      const trips = spies.reduce((n, s) => n + s.mock.calls.length, 0);
      for (const s of spies) s.mockRestore();
      expect(trips).toBe(4 + Math.ceil(46 / REMINDER_ITEMS_PER_BATCH)); // three reads of what is owed, one of what exists, then the batches
    }
    expect(await rows(`SELECT 1 FROM notification WHERE template_key = 'PLT-01'`)).toHaveLength(46); // one email for each person
  });
});

describe('API-411, run reminders now', () => {
  const runNow = async (who: TestPerson, e: Record<string, unknown> = {}) => call<PilotNotifyRunResult>(notifyEndpoints, 'API-411', await org.ctx(who, { env: e }));

  it('settles, makes today\'s reminders and flushes the outbox, and answers what it did (Wednesday 9 December)', async () => {
    await kpi(A1());
    await kpi(A2());
    // three people owe something (A1 and A2 a check-in, their manager the ratings): one email each, captured here (no SMTP set)
    expect(await runNow(org.admin)).toEqual({ today: '2026-12-09', made: 3, settled: 0, emailed: 3 });
    expect(await runNow(org.admin)).toEqual({ today: '2026-12-09', made: 0, settled: 0, emailed: 0 });
  });

  it('is for admins only, and not found in production', async () => {
    await expect(runNow(MGR())).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(runNow(org.admin, { ENVIRONMENT: 'production' })).rejects.toMatchObject({ code: 'NOT_FOUND', reason: 'not_here' });
    await expect(runNow(MGR(), { ENVIRONMENT: 'production' })).rejects.toMatchObject({ code: 'NOT_FOUND', reason: 'not_here' });
    expect(await runNow(org.admin, { ENVIRONMENT: 'staging' })).toMatchObject({ made: 0 });
  });
});
