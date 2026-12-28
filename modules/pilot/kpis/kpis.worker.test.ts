// API-370 to API-377 and API-414 on a database as production starts (migrations only), with the test organisation (people made the way production
// makes them): who may create, edit, close, delete, note and rate; the month window; NOT_FOUND for anyone with no basis; sealed text never
// stored in plain; the optimistic version; the team table. NOW is Wednesday 9 December 2026, 11:00 IST: this month is 2026-12.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PilotDepartmentPeriods, PilotKpiView, PilotPersonTeam, PilotTeam, PilotWritten } from '@pms/contracts/api';
import { addLine, addPerson, call, createTestOrg, rows, type TestOrg, type TestPerson } from '../../workspace/core/testkit.ts';
import { runReminders } from '../notify/reminders.ts';
import { kpisEndpoints } from './endpoints.ts';

let org: TestOrg;
const A1 = () => org.reportA1;
const MGR = () => org.managerA;

beforeAll(async () => {
  org = await createTestOrg();
});

const as = (who: TestPerson) => org.ctx(who);
const view = async (as_: TestPerson, of?: TestPerson) =>
  of === undefined || of.id === as_.id
    ? call<PilotKpiView>(kpisEndpoints, 'API-370', await as(as_))
    : call<PilotKpiView>(kpisEndpoints, 'API-371', await as(as_), { params: { personId: of.id } });
const create = async (who: TestPerson, personId: string, title: string, description?: string, period?: string) =>
  call<PilotWritten>(kpisEndpoints, 'API-372', await as(who), { body: { personId, title, ...(description === undefined ? {} : { description }), ...(period === undefined ? {} : { period }) } });
const update = async (who: TestPerson, id: string, body: Record<string, unknown>) => call<PilotWritten>(kpisEndpoints, 'API-373', await as(who), { params: { id }, body });
const remove = async (who: TestPerson, id: string) => call<{ id: string }>(kpisEndpoints, 'API-374', await as(who), { params: { id } });
const note = async (who: TestPerson, id: string, month: string, body: { comment: string; level?: number }) =>
  call<PilotWritten>(kpisEndpoints, 'API-375', await as(who), { params: { id, month }, body });
const rate = async (who: TestPerson, id: string, periodId: string, body: { level: number; comment?: string }, now?: string) =>
  call<PilotWritten>(kpisEndpoints, 'API-376', await (now === undefined ? as(who) : org.ctx(who, { now: now as never })), { params: { id, periodId }, body });
const periods = async (who: TestPerson) => call<PilotDepartmentPeriods>(kpisEndpoints, 'API-378', await as(who));
const setPeriod = async (who: TestPerson, id: string, period: string) => call(kpisEndpoints, 'API-379', await as(who), { params: { id }, body: { period } });
/** Makes a KPI as if made at `at`: its cadence too applies from then (as for a KPI made before `checkin_from` existed). */
const backdate = (id: string, at: string) => env.DB.prepare('UPDATE pilot_kpi SET created_at = ?2, checkin_from = NULL, version = version + 1 WHERE id = ?1').bind(id, at).run();

const THIS = '2026-12';
const LAST = '2026-11';

describe('creating a KPI', () => {
  it('lets a person add their own, with no approval, and a direct manager assign one to a report', async () => {
    const own = await create(A1(), A1().id, 'Write the migration guide', 'Covers the new billing tables.');
    const assigned = await create(MGR(), A1().id, 'Keep review turnaround under a day');
    expect(own.version).toBe(1);
    const mine = await view(A1());
    expect(mine.own.map((k) => [k.id, k.title, k.origin, k.state, k.createdBy.id])).toEqual([[own.id, 'Write the migration guide', 'own', 'active', A1().id]]);
    expect(mine.own[0]?.description).toBe('Covers the new billing tables.');
    expect(mine.assigned.map((k) => [k.id, k.origin, k.createdBy.id, k.description])).toEqual([[assigned.id, 'assigned', MGR().id, '']]);
    expect(mine.isSelf).toBe(true);
    expect(mine.canAssign).toBe(false);
    expect(mine.levels.map((l) => l.label)).toEqual(['Not started', 'Off track', 'On track', 'Beyond expectations']);
    expect(mine.window).toEqual({ current: THIS, previous: LAST });
  });

  it("refuses everyone else: a manager further up or an admin may see but not assign (403), anyone with no basis finds nothing (404)", async () => {
    await expect(create(org.head, A1().id, 'Not mine to assign')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(create(org.admin, A1().id, 'Not mine to assign')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(create(org.reportA2, A1().id, 'A peer')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(create(org.managerB, A1().id, 'Another team')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(create(A1(), org.reportA2.id, 'For a peer')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(create(A1(), MGR().id, 'For my manager')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('seals the description, and keeps the title as plain text of 1 to 120 characters', async () => {
    const made = await create(A1(), A1().id, 'Sealed one', 'A private description that must not be stored as it is.');
    const [row] = await rows<{ title: string; description_ct: string }>('SELECT title, description_ct FROM pilot_kpi WHERE id = ?1', made.id);
    expect(row?.title).toBe('Sealed one');
    expect(row?.description_ct.startsWith('v1.')).toBe(true);
    expect(row?.description_ct).not.toContain('private description');
    await expect(create(A1(), A1().id, '')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(create(A1(), A1().id, 'x'.repeat(121))).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('records the write in the audit trail without its content', async () => {
    const events = await rows<{ action: string; details: string | null }>(`SELECT action, details_json AS details FROM audit_event WHERE action = 'pilot.kpi.write' ORDER BY seq`);
    expect(events.length).toBeGreaterThan(0);
    expect(JSON.stringify(events)).not.toContain('migration guide');
  });
});

describe('who sees a person\'s KPIs', () => {
  it('is the person, their manager chain and admins: with what each may do', async () => {
    const byManager = await view(MGR(), A1());
    expect([byManager.isSelf, byManager.canAssign, byManager.canRate]).toEqual([false, true, true]);
    expect(byManager.assigned.length).toBeGreaterThan(0);
    for (const above of [org.head, org.admin]) {
      const seen = await view(above, A1());
      expect([seen.isSelf, seen.canAssign, seen.canRate]).toEqual([false, false, false]);
      expect(seen.assigned.length + seen.own.length).toBe(byManager.assigned.length + byManager.own.length);
    }
    expect((await view(A1(), A1())).isSelf).toBe(true);
  });

  it('answers NOT_FOUND to a peer, to another team and to a report, as for an unknown person', async () => {
    for (const who of [org.reportA2, org.managerB, org.reportB1, A1()]) {
      const target = who === A1() ? MGR() : A1();
      await expect(view(who, target)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
    await expect(call(kpisEndpoints, 'API-371', await as(MGR()), { params: { personId: crypto.randomUUID() } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('editing, closing and deleting', () => {
  it("is the creator side's: an assigned KPI by the person's direct manager, an own one by the person", async () => {
    const assigned = await create(MGR(), A1().id, 'Mentor the new joiners');
    const own = await create(A1(), A1().id, 'Learn the payments domain');
    await expect(update(A1(), assigned.id, { version: 1, title: 'Mine now' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(update(MGR(), own.id, { version: 1, title: 'Theirs now' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(update(org.head, assigned.id, { version: 1, title: 'Above' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(update(org.reportA2, assigned.id, { version: 1, title: 'Peer' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const changed = await update(MGR(), assigned.id, { version: 1, title: 'Mentor the two new joiners', description: 'Weekly, for a quarter.' });
    expect(changed.version).toBe(2);
    const seen = (await view(A1())).assigned.find((k) => k.id === assigned.id);
    expect([seen?.title, seen?.description, seen?.version, seen?.canEdit]).toEqual(['Mentor the two new joiners', 'Weekly, for a quarter.', 2, false]);
    expect((await view(MGR(), A1())).assigned.find((k) => k.id === assigned.id)?.canEdit).toBe(true);
    expect((await view(A1())).own.find((k) => k.id === own.id)?.canEdit).toBe(true);
    expect((await view(MGR(), A1())).own.find((k) => k.id === own.id)?.canEdit).toBe(false);
  });

  it('names the version it was based on: a stale one is 409, and an update with nothing in it is 400', async () => {
    const made = await create(A1(), A1().id, 'Stale test');
    await update(A1(), made.id, { version: 1, title: 'Stale test, edited' });
    await expect(update(A1(), made.id, { version: 1, title: 'Second writer' })).rejects.toMatchObject({ code: 'CONFLICT_STALE' });
    await expect(update(A1(), made.id, { version: 2 })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect((await rows<{ title: string }>('SELECT title FROM pilot_kpi WHERE id = ?1', made.id))[0]?.title).toBe('Stale test, edited');
  });


  it('closes and reopens a KPI, keeping its history, and refuses entries while it is closed', async () => {
    const made = await create(A1(), A1().id, 'To close');
    await note(A1(), made.id, THIS, { comment: 'Going well.' });
    const closed = await update(A1(), made.id, { version: 1, state: 'closed' });
    const [row] = await rows<{ state: string; closed_at: string | null }>('SELECT state, closed_at FROM pilot_kpi WHERE id = ?1', made.id);
    expect([row?.state, row?.closed_at]).toEqual(['closed', '2026-12-09T05:30:00.000Z']);
    await expect(note(A1(), made.id, THIS, { comment: 'More.' })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    await expect(rate(MGR(), made.id, THIS, { level: 2 })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    const history = (await view(A1())).own.find((k) => k.id === made.id);
    expect([history?.state, history?.notes[0]?.comment, history?.ratingOpen]).toEqual(['closed', 'Going well.', []]);
    const reopened = await update(A1(), made.id, { version: closed.version, state: 'active' });
    expect(reopened.version).toBe(3);
    expect((await rows<{ closed_at: string | null }>('SELECT closed_at FROM pilot_kpi WHERE id = ?1', made.id))[0]?.closed_at).toBeNull();
    await note(A1(), made.id, THIS, { comment: 'More.' });
  });

  it('deletes a KPI only while it has no note or rating, and only on the creator side', async () => {
    const empty = await create(A1(), A1().id, 'Delete me');
    const used = await create(A1(), A1().id, 'Keep me');
    const rated = await create(MGR(), A1().id, 'Rated early');
    await note(A1(), used.id, THIS, { comment: 'Started.' });
    await rate(MGR(), rated.id, THIS, { level: 3 });
    await expect(remove(MGR(), empty.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(remove(org.reportA2, empty.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(remove(A1(), used.id)).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    await expect(remove(MGR(), rated.id)).rejects.toMatchObject({ code: 'CONFLICT_STATE' }); // a rating is an entry
    expect(await remove(A1(), empty.id)).toEqual({ id: empty.id });
    expect(await rows('SELECT id FROM pilot_kpi WHERE id IN (?1, ?2)', empty.id, used.id)).toEqual([{ id: used.id }]);
    await expect(remove(A1(), empty.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('the monthly notes', () => {
  it("are the person's, in the current and the previous month, and either may be rewritten", async () => {
    const made = await create(A1(), A1().id, 'Notes test');
    await backdate(made.id, '2026-09-20T05:30:00.000Z');
    const first = await note(A1(), made.id, LAST, { comment: 'Last month.' });
    expect(first.version).toBe(1);
    expect((await note(A1(), made.id, LAST, { comment: 'Last month, revised.' })).version).toBe(2);
    await note(A1(), made.id, THIS, { comment: 'This month.' });
    const seen = (await view(A1())).own.find((k) => k.id === made.id);
    expect(seen?.notes.map((n) => [n.month, n.comment])).toEqual([
      [THIS, 'This month.'],
      [LAST, 'Last month, revised.'],
    ]);
  });

  it('are sealed, bound to the KPI and the month', async () => {
    const made = await create(A1(), A1().id, 'Sealed note');
    await note(A1(), made.id, THIS, { comment: 'My secret-ish thoughts about this.' });
    const [row] = await rows<{ self_ct: string }>('SELECT self_ct FROM pilot_kpi_month WHERE kpi_id = ?1', made.id);
    expect(row?.self_ct.startsWith('v1.')).toBe(true);
    expect(row?.self_ct).not.toContain('secret-ish');
    const other = await create(A1(), A1().id, 'Another KPI');
    await note(A1(), other.id, THIS, { comment: 'Plain words.' });
    const [theirs] = await rows<{ self_ct: string }>('SELECT self_ct FROM pilot_kpi_month WHERE kpi_id = ?1', other.id);
    await env.DB.prepare('UPDATE pilot_kpi_month SET self_ct = ?2, version = version + 1 WHERE kpi_id = ?1').bind(made.id, theirs?.self_ct).run();
    await expect(view(A1())).rejects.toBeDefined(); // moved to another row, it does not open
    await env.DB.prepare('UPDATE pilot_kpi_month SET self_ct = ?2, version = version + 1 WHERE kpi_id = ?1').bind(made.id, row?.self_ct).run();
  });

  it('stay monthly whatever the KPI period is, and are open for the current and the previous month only (by IST date), and not before the KPI was made', async () => {
    const made = await create(A1(), A1().id, 'Window test', undefined, 'yearly');
    await backdate(made.id, '2026-09-20T05:30:00.000Z');
    await note(A1(), made.id, LAST, { comment: 'Last month.' });
    await note(A1(), made.id, THIS, { comment: 'This month.' });
    for (const month of ['2026-10', '2026-09', '2026-01', '2027-01', '2026-13']) {
      await expect(note(A1(), made.id, month, { comment: 'Too early or too late.' }), month).rejects.toMatchObject({ code: month === '2026-13' ? 'NOT_FOUND' : 'WINDOW_CLOSED' });
    }
    const fresh = await create(A1(), A1().id, 'Made this month');
    await expect(note(A1(), fresh.id, LAST, { comment: 'Before it existed.' })).rejects.toMatchObject({ code: 'WINDOW_CLOSED' });
  });

  it('go by the IST date: at 00:10 IST on 1 January the window is December and January', async () => {
    const ctx = await org.ctx(A1(), { now: '2026-12-31T18:40:00.000Z' as never });
    const made = await call<PilotWritten>(kpisEndpoints, 'API-372', ctx, { body: { personId: A1().id, title: 'New year' } });
    expect((await call<PilotKpiView>(kpisEndpoints, 'API-370', ctx)).window).toEqual({ current: '2027-01', previous: '2026-12' });
    await call(kpisEndpoints, 'API-375', ctx, { params: { id: made.id, month: '2027-01' }, body: { comment: 'First.' } });
    await expect(call(kpisEndpoints, 'API-375', ctx, { params: { id: made.id, month: '2026-12' }, body: { comment: 'Before it existed.' } })).rejects.toMatchObject({ code: 'WINDOW_CLOSED' });
  });

  it("keep no level of the person's: an older tab's level is ignored, the column stays empty, and an old row with a level still reads as a note", async () => {
    const made = await create(A1(), A1().id, 'No level');
    await note(A1(), made.id, THIS, { comment: 'Only words.', level: 3 }); // from an older tab
    await env.DB.prepare('UPDATE pilot_kpi_month SET self_level = 2, version = version + 1 WHERE kpi_id = ?1').bind(made.id).run(); // as before 21 Dec
    expect((await view(A1())).own.find((k) => k.id === made.id)?.notes.map((n) => n.comment)).toEqual(['Only words.']);
    await note(A1(), made.id, THIS, { comment: 'Words, again.' });
    expect((await rows<{ self_level: number | null }>('SELECT self_level FROM pilot_kpi_month WHERE kpi_id = ?1', made.id))[0]?.self_level).toBeNull();
  });
  it('are the person alone who notes: their manager, a manager above, an admin and a peer may not', async () => {
    const made = await create(MGR(), A1().id, 'Note permissions');
    for (const who of [MGR(), org.head, org.admin]) await expect(note(who, made.id, THIS, { comment: 'Writing for them.' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(note(org.reportA2, made.id, THIS, { comment: 'A peer.' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(note(A1(), made.id, THIS, { comment: '' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(note(A1(), made.id, THIS, { comment: 'Fine.', level: 5 })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(note(A1(), made.id, THIS, { comment: 'x'.repeat(2001) })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});

describe('the ratings, once for each period', () => {
  it("are the person's direct manager's alone, on assigned and own KPIs: the person, a manager above, an admin and others may not", async () => {
    const assigned = await create(MGR(), A1().id, 'Rate permissions, assigned');
    const own = await create(A1(), A1().id, 'Rate permissions, own');
    for (const id of [assigned.id, own.id]) {
      await rate(MGR(), id, THIS, { level: 2, comment: 'Seen.' });
      for (const who of [A1(), org.head, org.admin]) await expect(rate(who, id, THIS, { level: 4 })).rejects.toMatchObject({ code: 'FORBIDDEN' });
      for (const who of [org.reportA2, org.managerB]) await expect(rate(who, id, THIS, { level: 4 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
    await expect(rate(MGR(), assigned.id, THIS, { level: 0 })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(rate(MGR(), assigned.id, THIS, { level: 2, comment: 'x'.repeat(2001) })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    const mine = await view(A1());
    for (const id of [assigned.id, own.id]) expect([...mine.assigned, ...mine.own].find((k) => k.id === id)?.ratings[0]?.comment).toBe('Seen.'); // the person sees it at once
  });

  it('are saved again for the same period, keeping the latest, with the comment sealed and absent when empty', async () => {
    const made = await create(MGR(), A1().id, 'Rewritten rating');
    await backdate(made.id, '2026-10-01T05:30:00.000Z');
    expect((await rate(MGR(), made.id, THIS, { level: 4, comment: 'Excellent delivery, with a candid note.' })).version).toBe(1);
    expect((await rate(MGR(), made.id, THIS, { level: 3 })).version).toBe(2);
    const [row] = await rows<{ level: number; comment_ct: string | null }>('SELECT level, comment_ct FROM pilot_kpi_rating WHERE kpi_id = ?1', made.id);
    expect([row?.level, row?.comment_ct]).toEqual([3, null]);
    await rate(MGR(), made.id, LAST, { level: 1, comment: 'Their candid view.' });
    const [sealed] = await rows<{ comment_ct: string }>('SELECT comment_ct FROM pilot_kpi_rating WHERE kpi_id = ?1 AND period_id = ?2', made.id, LAST);
    expect(sealed?.comment_ct.startsWith('v1.')).toBe(true);
    expect(sealed?.comment_ct).not.toContain('candid');
    const seen = (await view(MGR(), A1())).assigned.find((k) => k.id === made.id);
    expect(seen?.ratings.map((r) => [r.periodId, r.level, r.comment, r.by.id])).toEqual([
      [THIS, 3, '', MGR().id],
      [LAST, 1, 'Their candid view.', MGR().id],
    ]);
  });

  it('go on the KPI period: monthly KPIs rate this month and last, and rate nothing older, later or of another kind', async () => {
    const made = await create(MGR(), A1().id, 'Monthly rating', undefined, 'monthly');
    await backdate(made.id, '2026-10-01T05:30:00.000Z');
    expect((await view(A1())).assigned.find((k) => k.id === made.id)?.ratingOpen).toEqual([LAST, THIS]);
    await rate(MGR(), made.id, LAST, { level: 2 });
    for (const periodId of ['2026-10', '2027-01', '2026-Q4', '2026']) await expect(rate(MGR(), made.id, periodId, { level: 2 }), periodId).rejects.toMatchObject({ code: 'WINDOW_CLOSED' });
    await expect(rate(MGR(), made.id, '2026-Q9', { level: 2 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('open for a quarterly KPI from the first day of its last month and shut at the end of the month after, across the year end', async () => {
    const made = await create(MGR(), A1().id, 'Quarterly rating', undefined, 'quarterly');
    await backdate(made.id, '2026-10-01T05:30:00.000Z');
    await expect(rate(MGR(), made.id, '2026-Q3', { level: 2 })).rejects.toMatchObject({ code: 'WINDOW_CLOSED' }); // Q3 closed at the end of October
    expect((await view(MGR(), A1())).assigned.find((k) => k.id === made.id)?.ratingOpen).toEqual(['2026-Q4']);
    await rate(MGR(), made.id, '2026-Q4', { level: 3, comment: 'A good quarter.' });
    await rate(MGR(), made.id, '2026-Q4', { level: 4 }, '2027-01-31T10:00:00.000Z'); // the last day: still open
    await expect(rate(MGR(), made.id, '2026-Q4', { level: 4 }, '2027-02-01T05:30:00.000Z')).rejects.toMatchObject({ code: 'WINDOW_CLOSED' });
    expect((await rows<{ level: number }>('SELECT level FROM pilot_kpi_rating WHERE kpi_id = ?1', made.id))[0]?.level).toBe(4);
  });

  it('are not for a period that ended before the KPI was made', async () => {
    const made = await create(MGR(), A1().id, 'Made in December', undefined, 'monthly');
    await expect(rate(MGR(), made.id, LAST, { level: 2 })).rejects.toMatchObject({ code: 'WINDOW_CLOSED' });
    expect((await view(A1())).assigned.find((k) => k.id === made.id)?.ratingOpen).toEqual([THIS]);
  });

  it('keep their history after a manager change: the new manager rates and edits, the old one has no basis', async () => {
    const mover = await addPerson('Mover A', { departmentId: org.departments.b, managerId: org.managerB.id });
    const made = await create(org.managerB, mover.id, 'Before the move');
    await rate(org.managerB, made.id, THIS, { level: 2 });
    await env.DB.prepare('UPDATE reporting_line SET valid_to = ?2 WHERE person_id = ?1 AND valid_to IS NULL').bind(mover.id, '2026-12-09').run();
    await addLine(mover.id, org.managerA.id, { validFrom: '2026-12-09' });
    await expect(rate(org.managerB, made.id, THIS, { level: 3 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(update(org.managerB, made.id, { version: 1, title: 'Old manager' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await rate(org.managerA, made.id, THIS, { level: 3 });
    await update(org.managerA, made.id, { version: 1, title: 'After the move' });
    const seen = (await view(org.managerA, mover)).assigned.find((k) => k.id === made.id);
    expect([seen?.title, seen?.ratings[0]?.by.id, seen?.createdBy.id]).toEqual(['After the move', org.managerA.id, org.managerB.id]);
  });
});

describe('periods: the department default and the KPI choice', () => {
  it('are monthly where no department period is set, and for a person with no department', async () => {
    const made = await create(A1(), A1().id, 'Default period');
    expect((await view(A1())).own.find((k) => k.id === made.id)?.period).toBe('monthly');
    expect((await view(A1())).defaultPeriod).toBe('monthly');
    const stray = await addPerson('No Department A');
    expect((await call<PilotKpiView>(kpisEndpoints, 'API-370', await as(stray))).defaultPeriod).toBe('monthly');
  });

  it('are set for a department by an admin alone, and start the KPIs made after it', async () => {
    const before = await periods(org.admin);
    expect(before.items.map((i) => [i.department.name, i.period])).toEqual([['Department A', 'monthly'], ['Department B', 'monthly']]);
    await expect(periods(MGR())).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(setPeriod(MGR(), org.departments.a, 'quarterly')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(setPeriod(org.admin, org.departments.a, 'weekly')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(setPeriod(org.admin, crypto.randomUUID(), 'quarterly')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const old = await create(MGR(), A1().id, 'Made before');
    expect(await setPeriod(org.admin, org.departments.a, 'quarterly')).toEqual({ department: { id: org.departments.a, name: 'Department A' }, period: 'quarterly', checkin: 'monthly' });
    expect((await periods(org.admin)).items.map((i) => i.period)).toEqual(['quarterly', 'monthly']);
    const assigned = await create(MGR(), A1().id, 'Made after');
    const chosen = await create(A1(), A1().id, 'Chosen', undefined, 'half_yearly');
    const seen = await view(A1());
    expect(seen.defaultPeriod).toBe('quarterly');
    const period = (id: string) => [...seen.assigned, ...seen.own].find((k) => k.id === id)?.period;
    expect([period(old.id), period(assigned.id), period(chosen.id)]).toEqual(['monthly', 'quarterly', 'half_yearly']); // existing KPIs keep theirs
    await setPeriod(org.admin, org.departments.a, 'yearly'); // again: a second write
    expect((await rows<{ version: number }>('SELECT version FROM pilot_department_period WHERE org_unit_id = ?1', org.departments.a))[0]?.version).toBe(2);
    await setPeriod(org.admin, org.departments.a, 'monthly');
  });

  it("is changed later by the creator side, which moves the ratings it asks for and keeps the ones given", async () => {
    const made = await create(MGR(), A1().id, 'Changing period', undefined, 'monthly');
    await rate(MGR(), made.id, THIS, { level: 2 });
    await expect(update(A1(), made.id, { version: 1, period: 'quarterly' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await update(MGR(), made.id, { version: 1, period: 'quarterly' });
    const seen = (await view(A1())).assigned.find((k) => k.id === made.id);
    expect([seen?.period, seen?.ratingOpen, seen?.ratings.map((r) => r.periodId)]).toEqual(['quarterly', ['2026-Q4'], [THIS]]);
    await rate(MGR(), made.id, '2026-Q4', { level: 3 });
    await expect(rate(MGR(), made.id, '2026-12', { level: 3 })).rejects.toMatchObject({ code: 'WINDOW_CLOSED' });
  });
});

describe('check-in cadences (P12)', () => {
  const setDefaults = async (body: Record<string, unknown>) => call(kpisEndpoints, 'API-379', await as(org.admin), { params: { id: org.departments.b }, body });

  it("start a KPI with its department's cadence unless its creator chose one, and change with the creator side's update", async () => {
    await expect(setDefaults({})).rejects.toMatchObject({ code: 'VALIDATION_FAILED' }); // nothing to change
    await expect(setDefaults({ checkin: 'weekly' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(await setDefaults({ checkin: 'quarterly' })).toEqual({ department: { id: org.departments.b, name: 'Department B' }, period: 'monthly', checkin: 'quarterly' });
    expect(await setDefaults({ period: 'yearly' })).toEqual({ department: { id: org.departments.b, name: 'Department B' }, period: 'yearly', checkin: 'quarterly' }); // the cadence stays
    expect((await periods(org.admin)).items.find((i) => i.department.id === org.departments.b)).toMatchObject({ period: 'yearly', checkin: 'quarterly' });
    expect(await view(org.reportB1)).toMatchObject({ defaultPeriod: 'yearly', defaultCheckin: 'quarterly' });
    const inB = await create(org.reportB1, org.reportB1.id, 'Made in Department B');
    expect((await view(org.reportB1)).own.find((k) => k.id === inB.id)).toMatchObject({ period: 'yearly', checkin: 'quarterly' });
    const seenA = await view(A1());
    expect(seenA.defaultCheckin).toBe('monthly'); // Department A has none set
    expect(seenA.assigned.every((k) => k.checkin === 'monthly')).toBe(true); // made with no cadence given, in a department with none set
    const own = await create(A1(), A1().id, 'Cadence of my own');
    const chosen = await call<PilotWritten>(kpisEndpoints, 'API-372', await as(A1()), { body: { personId: A1().id, title: 'Chosen cadence', checkin: 'bimonthly' } });
    const checkinOf = async (id: string) => (await rows<{ checkin: string }>('SELECT checkin FROM pilot_kpi WHERE id = ?1', id))[0]?.checkin;
    expect([await checkinOf(own.id), await checkinOf(chosen.id)]).toEqual(['monthly', 'bimonthly']);
    await update(A1(), own.id, { version: 1, checkin: 'quarterly' });
    expect((await view(A1())).own.find((k) => k.id === own.id)).toMatchObject({ checkin: 'quarterly', period: 'monthly', version: 2 });
    await setDefaults({ period: 'monthly', checkin: 'monthly' });
  });

  it('R3: apply from the month they are set: a KPI keeps the month it was made or its cadence last changed, and a block that began before it is not owed', async () => {
    const fromOf = async (id: string) => (await rows<{ checkin_from: string | null }>('SELECT checkin_from FROM pilot_kpi WHERE id = ?1', id))[0]?.checkin_from;
    const shown = async (id: string) => (await view(org.reportA2)).own.find((k) => k.id === id)?.checkinFrom;
    const made = await call<PilotWritten>(kpisEndpoints, 'API-372', await as(org.reportA2), { body: { personId: org.reportA2.id, title: 'R3 cadence', checkin: 'quarterly' } });
    expect(await fromOf(made.id)).toBe(THIS); // made on 9 December
    expect(await shown(made.id)).toBe(THIS);
    await backdate(made.id, '2026-07-01T05:30:00.000Z'); // a KPI made in July, before the column: its cadence applies since July
    expect(await fromOf(made.id)).toBeNull();
    expect(await shown(made.id)).toBe('2026-07');
    const team = async () => (await call<PilotTeam>(kpisEndpoints, 'API-377', await as(MGR()))).people.find((p) => p.person.id === org.reportA2.id);
    const before = await team();
    await update(org.reportA2, made.id, { version: 2, title: 'R3 cadence, renamed' }); // no cadence change: the month stays
    expect(await fromOf(made.id)).toBeNull();
    await update(org.reportA2, made.id, { version: 3, checkin: 'quarterly' }); // the same cadence again: no change either
    expect(await fromOf(made.id)).toBeNull();
    await update(org.reportA2, made.id, { version: 4, checkin: 'bimonthly' }); // changed on 9 December: Nov–Dec began before it
    expect(await fromOf(made.id)).toBe(THIS);
    expect(await shown(made.id)).toBe(THIS);
    const after = await team();
    expect((before?.checkinsDue ?? 0) - (after?.checkinsDue ?? 0)).toBe(1); // Oct–Dec was due under quarterly; Nov–Dec is not asked for
    await remove(org.reportA2, made.id);
  });
});

describe('R5: a close, reopen, cadence change or delete settles the reminders it cleared at once', () => {
  const tenAm = '2026-12-21T04:30:00.000Z';
  const on21 = (who: TestPerson) => org.ctx(who, { now: tenAm as never });
  const itemsOf = (personId: string) =>
    rows<{ dedupe_key: string; done_at: string | null; params_json: string }>(
      `SELECT dedupe_key, done_at, params_json FROM pilot_notification WHERE person_id = ?1 AND kind IN ('rating_due','checkin_due') ORDER BY dedupe_key`,
      personId,
    );
  const ownKpi = async (title: string) => {
    const made = await call<PilotWritten>(kpisEndpoints, 'API-372', await as(org.reportB1), { body: { personId: org.reportB1.id, title, period: 'monthly', checkin: 'monthly' } });
    await backdate(made.id, '2026-10-01T05:30:00.000Z');
    return made.id;
  };
  const remind = async () => {
    await env.DB.prepare(`DELETE FROM pilot_notification`).run();
    await runReminders(env.DB, '2026-12-21' as never, tenAm as never); // Monday 21 December: November is owed by both sides
  };

  it("closing a report's only owed KPI settles the person's check-in item and the manager's rating item; deleting does too", async () => {
    const b1 = org.reportB1;
    const seen = await view(org.managerB, b1); // what earlier tests left open for Report B1, closed so that only this test's KPIs are owed
    for (const k of seen.own) if (k.state === 'active') await update(b1, k.id, { version: k.version, state: 'closed' });
    for (const k of seen.assigned) if (k.state === 'active') await update(org.managerB, k.id, { version: k.version, state: 'closed' });
    const first = await ownKpi('R5 first');
    await remind();
    expect((await itemsOf(b1.id)).map((i) => [i.dedupe_key, i.done_at])).toEqual([[`checkin_due:${b1.id}:2026-11`, null]]);
    expect((await itemsOf(org.managerB.id)).map((i) => [i.dedupe_key, i.done_at])).toEqual([[`rating_due:${org.managerB.id}:2026-11`, null]]);
    await call(kpisEndpoints, 'API-373', await on21(b1), { params: { id: first }, body: { version: 2, state: 'closed' } });
    expect((await itemsOf(b1.id)).map((i) => i.done_at)).toEqual([tenAm]);
    expect((await itemsOf(org.managerB.id)).map((i) => i.done_at)).toEqual([tenAm]);

    const second = await ownKpi('R5 second');
    await remind();
    await call(kpisEndpoints, 'API-374', await on21(b1), { params: { id: second } });
    expect((await itemsOf(b1.id)).map((i) => i.done_at)).toEqual([tenAm]);
    expect((await itemsOf(org.managerB.id)).map((i) => i.done_at)).toEqual([tenAm]);
  });

  it('a cadence change that leaves less owed settles or recounts the person\'s item; a title change settles nothing', async () => {
    const b1 = org.reportB1;
    const one = await ownKpi('R5 one');
    const two = await ownKpi('R5 two');
    await remind();
    expect((await itemsOf(b1.id)).map((i) => i.params_json)).toEqual(['{"count":2,"month":"2026-11"}']);
    await call(kpisEndpoints, 'API-373', await on21(b1), { params: { id: one }, body: { version: 2, title: 'R5 one, renamed' } });
    expect((await itemsOf(b1.id)).map((i) => [i.params_json, i.done_at])).toEqual([['{"count":2,"month":"2026-11"}', null]]);
    await call(kpisEndpoints, 'API-373', await on21(b1), { params: { id: one }, body: { version: 3, checkin: 'bimonthly' } });
    expect((await itemsOf(b1.id)).map((i) => [i.params_json, i.done_at])).toEqual([['{"count":1,"month":"2026-11"}', null]]); // R2: one KPI left
    await call(kpisEndpoints, 'API-373', await on21(b1), { params: { id: two }, body: { version: 2, checkin: 'quarterly' } });
    expect((await itemsOf(b1.id)).map((i) => i.done_at)).toEqual([tenAm]);
    for (const id of [one, two]) await call(kpisEndpoints, 'API-374', await on21(b1), { params: { id } });
  });
});

describe('the team table (API-377)', () => {
  it("lists the viewer's direct reports with the check-ins due and written and the ratings to give", async () => {
    const before = await call<PilotTeam>(kpisEndpoints, 'API-377', await as(MGR()));
    expect(before.month).toBe(THIS);
    expect(before.people.map((p) => p.person.displayName)).toEqual(['Mover A', 'Report A1', 'Report A2']);
    const a1 = before.people.find((p) => p.person.id === A1().id);
    expect(a1 !== undefined && a1.activeKpis >= 6 && a1.checkinsDue > 0 && a1.checkinsWritten > 0 && a1.rateable > 0 && a1.rated > 0 && a1.toRate > 0).toBe(true);
    expect(a1 !== undefined && a1.rated + a1.toRate === a1.rateable).toBe(true);
    expect(before.people.find((p) => p.person.id === org.reportA2.id)).toMatchObject({ activeKpis: 0, checkinsDue: 0, checkinsWritten: 0, rateable: 0, rated: 0, toRate: 0, selfFeedbackOpen: 0 });
  });

  it('counts exactly: a rating clears a KPI to rate, a quarterly KPI counts from December, a closed KPI leaves the counts, and a request shows as open self feedback', async () => {
    const a2 = org.reportA2;
    const one = await create(MGR(), a2.id, 'First', undefined, 'monthly');
    const two = await create(MGR(), a2.id, 'Second', undefined, 'monthly');
    const quarter = await create(MGR(), a2.id, 'Third', undefined, 'quarterly');
    const row = async () => (await call<PilotTeam>(kpisEndpoints, 'API-377', await as(MGR()))).people.find((p) => p.person.id === a2.id);
    expect(await row()).toMatchObject({ activeKpis: 3, checkinsDue: 3, checkinsWritten: 0, rateable: 3, rated: 0, toRate: 3 });
    await note(a2, one.id, THIS, { comment: 'Done.' });
    await rate(MGR(), one.id, THIS, { level: 3 }); // made this month: only this month's window applies
    expect(await row()).toMatchObject({ checkinsDue: 3, checkinsWritten: 1, rateable: 3, rated: 1, toRate: 2 });
    await backdate(two.id, '2026-10-01T05:30:00.000Z'); // a monthly KPI with last month's window open too: rated only when both are
    await rate(MGR(), two.id, THIS, { level: 1 });
    expect(await row()).toMatchObject({ rateable: 3, rated: 1, toRate: 2 });
    await rate(MGR(), two.id, LAST, { level: 1 });
    expect(await row()).toMatchObject({ rateable: 3, rated: 2, toRate: 1 });
    await rate(MGR(), quarter.id, '2026-Q4', { level: 2 });
    expect(await row()).toMatchObject({ rateable: 3, rated: 3, toRate: 0 });
    await update(MGR(), two.id, { version: 2, state: 'closed' });
    expect(await row()).toMatchObject({ activeKpis: 2, rateable: 2, rated: 2, toRate: 0 });
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO pilot_self_feedback (id, person_id, requested_by, request_note_ct, requested_at, state, created_at, updated_at) VALUES (?1, ?2, ?3, NULL, '2026-12-08T05:30:00.000Z', 'requested', '2026-12-08T05:30:00.000Z', '2026-12-08T05:30:00.000Z')`,
    ).bind(id, a2.id, MGR().id).run();
    expect(await row()).toMatchObject({ selfFeedbackOpen: 1 });
  });

  it("counts a check-in only for a KPI that has one due: a quarterly KPI has none between its due months, and a note in any month of the block counts for the block", async () => {
    const a2 = org.reportA2;
    const DEC = '2026-12-09T05:30:00.000Z';
    const JAN = '2027-01-05T05:30:00.000Z'; // the blocks due in December are open to 31 January
    const FEB = '2027-02-05T05:30:00.000Z'; // the bimonthly Jan–Feb block is due; the quarterly one is not due until March
    const counts = async (now: string) => {
      const r = (await call<PilotTeam>(kpisEndpoints, 'API-377', await org.ctx(MGR(), { now: now as never }))).people.find((p) => p.person.id === a2.id);
      return { due: r?.checkinsDue ?? 0, written: r?.checkinsWritten ?? 0 };
    };
    const base = { dec: await counts(DEC), jan: await counts(JAN), feb: await counts(FEB) };
    const made = async (title: string, checkin: string) => {
      const kpi = await call<PilotWritten>(kpisEndpoints, 'API-372', await as(MGR()), { body: { personId: a2.id, title, period: 'monthly', checkin } });
      await backdate(kpi.id, '2026-07-01T05:30:00.000Z');
      return kpi.id;
    };
    const quarterly = await made('Quarterly check-ins', 'quarterly');
    const bimonthly = await made('Bimonthly check-ins', 'bimonthly');
    const write = (kpiId: string, month: string) =>
      env.DB.prepare(`INSERT INTO pilot_kpi_month (kpi_id, month, self_ct, self_at, created_at, updated_at) VALUES (?1, ?2, 'v1.sealed', '2026-12-01T05:30:00.000Z', '2026-12-01T05:30:00.000Z', '2026-12-01T05:30:00.000Z')`).bind(kpiId, month).run();
    const delta = async (now: string, from: { due: number; written: number }) => {
      const c = await counts(now);
      return { due: c.due - from.due, written: c.written - from.written };
    };
    expect(await delta(DEC, base.dec)).toEqual({ due: 2, written: 0 }); // Oct–Dec and Nov–Dec
    expect(await delta(JAN, base.jan)).toEqual({ due: 2, written: 0 });
    expect(await delta(FEB, base.feb)).toEqual({ due: 1, written: 0 }); // the quarterly KPI is in neither count
    await write(bimonthly, '2026-12'); // the block's last month
    await write(quarterly, '2026-10'); // the block's first month
    expect(await delta(DEC, base.dec)).toEqual({ due: 2, written: 2 });
    expect(await delta(JAN, base.jan)).toEqual({ due: 2, written: 2 });
    expect(await delta(FEB, base.feb)).toEqual({ due: 1, written: 0 }); // December's note does not cover January-February
  });

  it('is empty for someone with no reports, and counts only direct reports, not those further down', async () => {
    expect((await call<PilotTeam>(kpisEndpoints, 'API-377', await as(A1()))).people).toEqual([]);
    expect((await call<PilotTeam>(kpisEndpoints, 'API-377', await as(org.head))).people.map((p) => p.person.displayName)).toEqual(['Manager A', 'Manager B']);
  });
});

describe("a person's own team, going down the line (API-414)", () => {
  const teamOf = async (viewer: TestPerson, of: TestPerson | string) =>
    call<PilotPersonTeam>(kpisEndpoints, 'API-414', await as(viewer), { params: { personId: typeof of === 'string' ? of : of.id } });
  const names = (team: PilotPersonTeam) => team.people.map((p) => p.person.displayName).sort();

  it('lets the head open a manager, see who reports to them, and open those people read-only', async () => {
    const managers = await teamOf(org.head, MGR());
    expect(names(managers)).toEqual(expect.arrayContaining(['Report A1', 'Report A2'])); // and anyone an earlier test moved in
    expect(managers.reportsTo?.id).toBe(org.head.id);
    const below = await teamOf(org.head, A1());
    expect(below.people).toEqual([]);
    expect(below.reportsTo?.id).toBe(MGR().id); // the way back up is the manager, whom the head may open
    const seen = await view(org.head, A1());
    expect([seen.canAssign, seen.canRate]).toEqual([false, false]);
  });

  it('gives the same rows as My team for a manager, to the manager, an admin and the person themself', async () => {
    const own = await call<PilotTeam>(kpisEndpoints, 'API-377', await as(MGR()));
    for (const viewer of [org.head, org.admin, MGR()]) expect((await teamOf(viewer, MGR())).people, viewer.email).toEqual(own.people);
    expect(names(await teamOf(org.admin, org.managerB))).toEqual(['Report B1']);
  });

  it('answers NOT_FOUND across teams, up the line and to HR: a manager sees only their own line', async () => {
    const leader = await addPerson('Leader A');
    await addLine(org.head.id, leader.id);
    const refused: [TestPerson, TestPerson | string][] = [
      [org.managerB, MGR()], // another manager
      [org.managerB, A1()], // another team's person
      [org.reportB1, A1()],
      [A1(), MGR()], // one's own manager
      [MGR(), org.head], // the head above
      [org.head, leader], // leadership above the head
      [org.head, org.admin], // HR, outside the head's line
      [MGR(), crypto.randomUUID()], // nobody
    ];
    for (const [viewer, of] of refused) await expect(teamOf(viewer, of), `${viewer.email}`).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await teamOf(leader, org.head)).people.map((p) => p.person.id).sort()).toEqual([MGR().id, org.managerB.id].sort());
  });
});

describe('the endpoints as served', () => {
  it('are one table, with the reads declared apart from the writes', () => {
    expect(kpisEndpoints.map((r) => [r.contract.id, r.contract.method])).toEqual([
      ['API-370', 'GET'],
      ['API-371', 'GET'],
      ['API-372', 'POST'],
      ['API-373', 'POST'],
      ['API-374', 'POST'],
      ['API-375', 'POST'],
      ['API-376', 'POST'],
      ['API-377', 'GET'],
      ['API-414', 'GET'],
      ['API-378', 'GET'],
      ['API-379', 'POST'],
    ]);
  });
});
