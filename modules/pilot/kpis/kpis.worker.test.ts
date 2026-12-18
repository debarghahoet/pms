// API-370 to API-377 on a database as production starts (migrations only), with the test organisation (people made the way production
// makes them): who may create, edit, close, delete, note and rate; the month window; NOT_FOUND for anyone with no basis; sealed text never
// stored in plain; the optimistic version; the team table. NOW is Wednesday 9 December 2026, 11:00 IST: this month is 2026-12.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PilotKpiView, PilotTeam, PilotWritten } from '@pms/contracts/api';
import { addLine, addPerson, call, createTestOrg, rows, type TestOrg, type TestPerson } from '../../workspace/core/testkit.ts';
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
const create = async (who: TestPerson, personId: string, title: string, description?: string) =>
  call<PilotWritten>(kpisEndpoints, 'API-372', await as(who), { body: { personId, title, ...(description === undefined ? {} : { description }) } });
const update = async (who: TestPerson, id: string, body: Record<string, unknown>) => call<PilotWritten>(kpisEndpoints, 'API-373', await as(who), { params: { id }, body });
const remove = async (who: TestPerson, id: string) => call<{ id: string }>(kpisEndpoints, 'API-374', await as(who), { params: { id } });
const note = async (who: TestPerson, id: string, month: string, body: { comment: string; level: number }) =>
  call<PilotWritten>(kpisEndpoints, 'API-375', await as(who), { params: { id, month }, body });
const rate = async (who: TestPerson, id: string, month: string, body: { level: number; comment?: string }) =>
  call<PilotWritten>(kpisEndpoints, 'API-376', await as(who), { params: { id, month }, body });
const backdate = (id: string, at: string) => env.DB.prepare('UPDATE pilot_kpi SET created_at = ?2, version = version + 1 WHERE id = ?1').bind(id, at).run();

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
    expect(mine.levels.map((l) => l.label)).toEqual(['Good', 'Better', 'Best', 'Outstanding']);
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
    await note(A1(), made.id, THIS, { comment: 'Going well.', level: 2 });
    const closed = await update(A1(), made.id, { version: 1, state: 'closed' });
    const [row] = await rows<{ state: string; closed_at: string | null }>('SELECT state, closed_at FROM pilot_kpi WHERE id = ?1', made.id);
    expect([row?.state, row?.closed_at]).toEqual(['closed', '2026-12-09T05:30:00.000Z']);
    await expect(note(A1(), made.id, THIS, { comment: 'More.', level: 2 })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    await expect(rate(MGR(), made.id, THIS, { level: 2 })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    const history = (await view(A1())).own.find((k) => k.id === made.id);
    expect(history?.state).toBe('closed');
    expect(history?.months[0]?.note?.comment).toBe('Going well.');
    const reopened = await update(A1(), made.id, { version: closed.version, state: 'active' });
    expect(reopened.version).toBe(3);
    expect((await rows<{ closed_at: string | null }>('SELECT closed_at FROM pilot_kpi WHERE id = ?1', made.id))[0]?.closed_at).toBeNull();
    await note(A1(), made.id, THIS, { comment: 'More.', level: 3 });
  });

  it('deletes a KPI only while no month has an entry, and only on the creator side', async () => {
    const empty = await create(A1(), A1().id, 'Delete me');
    const used = await create(A1(), A1().id, 'Keep me');
    await note(A1(), used.id, THIS, { comment: 'Started.', level: 1 });
    await expect(remove(MGR(), empty.id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(remove(org.reportA2, empty.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(remove(A1(), used.id)).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    expect(await remove(A1(), empty.id)).toEqual({ id: empty.id });
    expect(await rows('SELECT id FROM pilot_kpi WHERE id IN (?1, ?2)', empty.id, used.id)).toEqual([{ id: used.id }]);
    await expect(remove(A1(), empty.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('refuses a rating-only entry to delete too: a rating is an entry', async () => {
    const made = await create(MGR(), A1().id, 'Rated early');
    await rate(MGR(), made.id, THIS, { level: 3 });
    await expect(remove(MGR(), made.id)).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
  });
});

describe('the month entries', () => {
  it("takes the person's note and level, either side first, and shows the rating to the person at once", async () => {
    const made = await create(MGR(), A1().id, 'Ship the retry service');
    const early = await rate(MGR(), made.id, THIS, { level: 4, comment: 'Excellent delivery.' });
    expect(early.version).toBe(1);
    let mine = (await view(A1())).assigned.find((k) => k.id === made.id);
    expect(mine?.months).toEqual([{ month: THIS, note: null, rating: { level: 4, comment: 'Excellent delivery.', by: { id: MGR().id, displayName: 'Manager A' }, at: '2026-12-09T05:30:00.000Z' } }]);
    const written = await note(A1(), made.id, THIS, { comment: 'Shipped, with the runbook.', level: 3 });
    expect(written.version).toBe(2);
    mine = (await view(A1())).assigned.find((k) => k.id === made.id);
    expect(mine?.months[0]?.note).toEqual({ comment: 'Shipped, with the runbook.', level: 3, at: '2026-12-09T05:30:00.000Z' });
    expect(mine?.months[0]?.rating?.level).toBe(4);
    // both are editable inside the window, and an edit keeps the other half
    await note(A1(), made.id, THIS, { comment: 'Shipped; runbook reviewed.', level: 4 });
    await rate(MGR(), made.id, THIS, { level: 3 });
    const after = (await view(MGR(), A1())).assigned.find((k) => k.id === made.id)?.months[0];
    expect([after?.note?.comment, after?.note?.level, after?.rating?.level, after?.rating?.comment]).toEqual(['Shipped; runbook reviewed.', 4, 3, '']);
  });

  it('seals the note and the rating comment, bound to the KPI and the month', async () => {
    const made = await create(MGR(), A1().id, 'Sealed entries');
    await note(A1(), made.id, THIS, { comment: 'My secret-ish thoughts about this.', level: 2 });
    await rate(MGR(), made.id, THIS, { level: 2, comment: 'Their candid view.' });
    const [row] = await rows<{ self_ct: string; manager_ct: string; self_level: number; manager_level: number }>('SELECT self_ct, manager_ct, self_level, manager_level FROM pilot_kpi_month WHERE kpi_id = ?1', made.id);
    for (const ct of [row?.self_ct, row?.manager_ct]) expect(ct?.startsWith('v1.')).toBe(true);
    expect(row?.self_ct).not.toContain('secret-ish');
    expect(row?.manager_ct).not.toContain('candid');
    expect([row?.self_level, row?.manager_level]).toEqual([2, 2]);
    // moved to another row, the ciphertext does not open
    await env.DB.prepare(`UPDATE pilot_kpi_month SET self_ct = ?2, version = version + 1 WHERE kpi_id = ?1`).bind(made.id, row?.manager_ct).run();
    await expect(view(A1())).rejects.toBeDefined();
    await env.DB.prepare(`UPDATE pilot_kpi_month SET self_ct = ?2, version = version + 1 WHERE kpi_id = ?1`).bind(made.id, row?.self_ct).run();
  });

  it('keeps no comment for a rating with none', async () => {
    const made = await create(MGR(), A1().id, 'No comment rating');
    await rate(MGR(), made.id, THIS, { level: 1 });
    expect((await rows<{ manager_ct: string | null }>('SELECT manager_ct FROM pilot_kpi_month WHERE kpi_id = ?1', made.id))[0]?.manager_ct).toBeNull();
  });

  it('is open for the current and the previous month only (by IST date), and not before the KPI was made', async () => {
    const made = await create(A1(), A1().id, 'Window test');
    await backdate(made.id, '2026-09-20T05:30:00.000Z');
    await note(A1(), made.id, LAST, { comment: 'Last month.', level: 2 });
    await note(A1(), made.id, THIS, { comment: 'This month.', level: 2 });
    for (const month of ['2026-10', '2026-09', '2026-01', '2027-01', '2026-13']) {
      const attempt = note(A1(), made.id, month, { comment: 'Too early or too late.', level: 2 });
      await expect(attempt, month).rejects.toMatchObject({ code: month === '2026-13' ? 'NOT_FOUND' : 'WINDOW_CLOSED' });
    }
    await expect(rate(MGR(), made.id, '2026-10', { level: 2 })).rejects.toBeDefined(); // a manager has no basis for an own KPI of a person they do not manage? they do: window closed
    // a KPI made this month has no previous month to write
    const fresh = await create(A1(), A1().id, 'Made this month');
    await expect(note(A1(), fresh.id, LAST, { comment: 'Before it existed.', level: 1 })).rejects.toMatchObject({ code: 'WINDOW_CLOSED' });
  });

  it('is by the IST date: at 00:10 IST on 1 January the window is December and January', async () => {
    const newYear = '2026-12-31T18:40:00.000Z'; // 00:10 IST on 1 January 2027
    const ctx = await org.ctx(A1(), { now: newYear as never });
    const made = await call<PilotWritten>(kpisEndpoints, 'API-372', ctx, { body: { personId: A1().id, title: 'New year' } });
    const first = await call<PilotKpiView>(kpisEndpoints, 'API-370', ctx);
    expect(first.window).toEqual({ current: '2027-01', previous: '2026-12' });
    await call(kpisEndpoints, 'API-375', ctx, { params: { id: made.id, month: '2027-01' }, body: { comment: 'First.', level: 1 } });
    await expect(call(kpisEndpoints, 'API-375', ctx, { params: { id: made.id, month: '2026-12' }, body: { comment: 'Before it existed.', level: 1 } })).rejects.toMatchObject({ code: 'WINDOW_CLOSED' });
  });

  it('is the person alone who notes: their manager, a manager above, an admin and a peer may not', async () => {
    const made = await create(MGR(), A1().id, 'Note permissions');
    await expect(note(MGR(), made.id, THIS, { comment: 'Writing for them.', level: 2 })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(note(org.head, made.id, THIS, { comment: 'Writing for them.', level: 2 })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(note(org.admin, made.id, THIS, { comment: 'Writing for them.', level: 2 })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(note(org.reportA2, made.id, THIS, { comment: 'A peer.', level: 2 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(note(A1(), made.id, THIS, { comment: '', level: 2 })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(note(A1(), made.id, THIS, { comment: 'Fine.', level: 5 })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(note(A1(), made.id, THIS, { comment: 'x'.repeat(2001), level: 1 })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it("is the person's direct manager alone who rates, on assigned and own KPIs: the person, a manager above, an admin and others may not", async () => {
    const assigned = await create(MGR(), A1().id, 'Rate permissions, assigned');
    const own = await create(A1(), A1().id, 'Rate permissions, own');
    for (const id of [assigned.id, own.id]) {
      await rate(MGR(), id, THIS, { level: 2, comment: 'Seen.' });
      await expect(rate(A1(), id, THIS, { level: 4 })).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(rate(org.head, id, THIS, { level: 4 })).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(rate(org.admin, id, THIS, { level: 4 })).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(rate(org.reportA2, id, THIS, { level: 4 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(rate(org.managerB, id, THIS, { level: 4 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
    await expect(rate(MGR(), assigned.id, THIS, { level: 0 })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(rate(MGR(), assigned.id, THIS, { level: 2, comment: 'x'.repeat(2001) })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    // the person sees it on both
    const mine = await view(A1());
    for (const id of [assigned.id, own.id]) expect([...mine.assigned, ...mine.own].find((k) => k.id === id)?.months[0]?.rating?.comment).toBe('Seen.');
  });

  it('keeps entries after a manager change: the new manager rates and edits, the old one has no basis', async () => {
    const mover = await addPerson('Mover A', { departmentId: org.departments.b, managerId: org.managerB.id });
    const made = await create(org.managerB, mover.id, 'Before the move');
    await rate(org.managerB, made.id, THIS, { level: 2 });
    await env.DB.prepare(`UPDATE reporting_line SET valid_to = ?2 WHERE person_id = ?1 AND valid_to IS NULL`).bind(mover.id, '2026-12-09').run();
    await addLine(mover.id, org.managerA.id, { validFrom: '2026-12-09' });
    await expect(rate(org.managerB, made.id, THIS, { level: 3 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(update(org.managerB, made.id, { version: 1, title: 'Old manager' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await rate(org.managerA, made.id, THIS, { level: 3 });
    await update(org.managerA, made.id, { version: 1, title: 'After the move' });
    const seen = (await view(org.managerA, mover)).assigned.find((k) => k.id === made.id);
    expect([seen?.title, seen?.months[0]?.rating?.by.id, seen?.createdBy.id]).toEqual(['After the move', org.managerA.id, org.managerB.id]);
  });
});

describe('the team table (API-377)', () => {
  it("lists the viewer's direct reports with this month's counts over active KPIs", async () => {
    const before = await call<PilotTeam>(kpisEndpoints, 'API-377', await as(MGR()));
    expect(before.month).toBe(THIS);
    expect(before.people.map((p) => p.person.displayName)).toEqual(['Mover A', 'Report A1', 'Report A2']);
    const a1 = before.people.find((p) => p.person.id === A1().id);
    expect(a1 !== undefined && a1.activeKpis >= 6).toBe(true);
    expect(a1 !== undefined && a1.notesWritten > 0 && a1.rated > 0).toBe(true);
    expect(a1?.toRate).toBeGreaterThan(0);
    expect(before.people.find((p) => p.person.id === org.reportA2.id)).toMatchObject({ activeKpis: 0, notesWritten: 0, rated: 0, toRate: 0, selfFeedbackOpen: 0 });
  });

  it('counts exactly: a note makes one to rate, the rating clears it, a closed KPI leaves the counts, and a request shows as open self feedback', async () => {
    const a2 = org.reportA2;
    const one = await create(MGR(), a2.id, 'First');
    const two = await create(MGR(), a2.id, 'Second');
    const row = async () => (await call<PilotTeam>(kpisEndpoints, 'API-377', await as(MGR()))).people.find((p) => p.person.id === a2.id);
    expect(await row()).toMatchObject({ activeKpis: 2, notesWritten: 0, rated: 0, toRate: 0 });
    await note(a2, one.id, THIS, { comment: 'Done.', level: 3 });
    expect(await row()).toMatchObject({ notesWritten: 1, rated: 0, toRate: 1 });
    await rate(MGR(), one.id, THIS, { level: 3 });
    await rate(MGR(), two.id, THIS, { level: 1 });
    expect(await row()).toMatchObject({ notesWritten: 1, rated: 2, toRate: 0 });
    await update(MGR(), two.id, { version: 1, state: 'closed' });
    expect(await row()).toMatchObject({ activeKpis: 1, notesWritten: 1, rated: 1 });
    const id = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO pilot_self_feedback (id, person_id, requested_by, request_note_ct, requested_at, state, created_at, updated_at) VALUES (?1, ?2, ?3, NULL, '2026-12-08T05:30:00.000Z', 'requested', '2026-12-08T05:30:00.000Z', '2026-12-08T05:30:00.000Z')`,
    ).bind(id, a2.id, MGR().id).run();
    expect(await row()).toMatchObject({ selfFeedbackOpen: 1 });
  });

  it('is empty for someone with no reports, and counts only direct reports, not those further down', async () => {
    expect((await call<PilotTeam>(kpisEndpoints, 'API-377', await as(A1()))).people).toEqual([]);
    expect((await call<PilotTeam>(kpisEndpoints, 'API-377', await as(org.head))).people.map((p) => p.person.displayName)).toEqual(['Manager A', 'Manager B']);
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
    ]);
  });
});
