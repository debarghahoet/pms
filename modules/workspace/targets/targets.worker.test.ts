// The targets module at handler level, on a database as production starts (migrations only): the main flow from
// setting a target to archiving it, and a stranger refused each kind of data the module holds (a target, its entries, its
// definition, the lists). People are role labels: see createTestOrg() in ../core/testkit.ts.
import type { WsTarget, WsTargetDetail, WsTargetEntrySaved, WsTargetMine, WsTargetSubjects, WsTargetTeam } from '@pms/contracts/api';
import { beforeAll, describe, expect, it } from 'vitest';
import { addDepartment, addLine, addPerson, call, createTestOrg, rows, type TestOrg, TODAY } from '../core/testkit.ts';
import { targetsEndpoints } from './endpoints.ts';

let org: TestOrg;
beforeAll(async () => {
  org = await createTestOrg();
});

const LEADS = {
  metricName: 'Leads generated',
  unit: 'number',
  direction: 'higher',
  aggregation: 'sum',
  cadence: 'daily',
  periodLabel: 'December 2026',
  periodFrom: '2026-12-01',
  periodTo: '2026-12-31',
  targetValue: 1_000_000,
} as const;

const as = async (who: Parameters<TestOrg['ctx']>[0]) => org.ctx(who);
const create = async (who: Parameters<TestOrg['ctx']>[0], subjects: readonly string[], more: Record<string, unknown> = {}) =>
  call<{ ids: string[] }>(targetsEndpoints, 'API-224', await as(who), { body: { ...LEADS, subjectPersonIds: subjects, ...more } });
const detail = async (who: Parameters<TestOrg['ctx']>[0], id: string) => call<WsTargetDetail>(targetsEndpoints, 'API-223', await as(who), { params: { id } });
const enter = async (who: Parameters<TestOrg['ctx']>[0], id: string, entryOn: string, value: number, note = '') =>
  call<WsTargetEntrySaved>(targetsEndpoints, 'API-227', await as(who), { params: { id }, body: { entryOn, value, note } });

describe('an empty database', () => {
  it('answers every list with nothing, for a person, a manager and an admin', async () => {
    expect(await call<WsTargetMine>(targetsEndpoints, 'API-220', await as(org.reportA1))).toEqual({ items: [], truncated: false });
    const team = await call<WsTargetTeam>(targetsEndpoints, 'API-221', await as(org.admin));
    expect(team.items).toEqual([]);
    expect(team.departments.map((d) => d.name)).toEqual(['Department A', 'Department B']);
    expect((await call<WsTargetTeam>(targetsEndpoints, 'API-221', await as(org.managerA))).departments).toEqual([]);
    expect((await call<WsTargetSubjects>(targetsEndpoints, 'API-222', await as(org.reportA1))).items).toEqual([]);
  });
});

describe('the main flow', () => {
  let leadsA1 = '';
  let leadsA2 = '';

  it('lets a manager set one target for several reports, and offers only their reports to choose from', async () => {
    const subjects = await call<WsTargetSubjects>(targetsEndpoints, 'API-222', await as(org.managerA));
    expect(subjects.items.map((p) => p.displayName)).toEqual(['Report A1', 'Report A2']);
    const made = await create(org.managerA, [org.reportA1.id, org.reportA2.id]);
    [leadsA1, leadsA2] = made.ids as [string, string];
    expect(new Set(made.ids).size).toBe(2);
    const saved = await rows<{ subject_person_id: string; set_by_person_id: string; state: string; target_value: number }>('SELECT * FROM ws_target ORDER BY subject_person_id');
    expect(saved).toHaveLength(2);
    expect(saved.every((r) => r.set_by_person_id === org.managerA.id && r.state === 'active' && r.target_value === 1_000_000)).toBe(true);
    const audits = await rows<{ action: string }>(`SELECT action FROM audit_event WHERE action = 'target.write'`);
    expect(audits).toHaveLength(1);
    const lines = await rows<{ summary: string }>(`SELECT summary FROM ws_activity WHERE entity_kind = 'target'`);
    expect(lines.map((l) => l.summary)).toEqual(['Set the target', 'Set the target']);
  });

  it('shows the subject the target with no entries yet: on pace this early only if nothing is due, behind otherwise', async () => {
    const mine = await call<WsTargetMine>(targetsEndpoints, 'API-220', await as(org.reportA1));
    expect(mine.items).toHaveLength(1);
    const [target] = mine.items as [WsTarget];
    expect(target).toMatchObject({ id: leadsA1, actualValue: null, achievementPercent: 0, elapsedPercent: 29, pace: 'behind', entryCount: 0, entryDue: true });
    expect(target.subject.displayName).toBe('Report A1');
    expect(target.setBy.displayName).toBe('Manager A');
  });

  it('lets the subject add entries, replaces one for the same date, and works out achievement and pace', async () => {
    expect(await enter(org.reportA1, leadsA1, '2026-12-07', 100_000, 'First week')).toMatchObject({ replaced: false });
    const second = await enter(org.reportA1, leadsA1, '2026-12-08', 200_000);
    expect(second.replaced).toBe(false);
    const again = await enter(org.reportA1, leadsA1, '2026-12-08', 150_000, 'Corrected');
    expect(again).toEqual({ id: second.id, replaced: true });
    expect(await rows('SELECT id FROM ws_target_entry WHERE target_id = ?', leadsA1)).toHaveLength(2);

    const mine = await call<WsTargetMine>(targetsEndpoints, 'API-220', await as(org.reportA1));
    expect(mine.items[0]).toMatchObject({ actualValue: 250_000, achievementPercent: 25, elapsedPercent: 29, pace: 'on_pace', entryCount: 2, lastEntryOn: '2026-12-08', entryDue: true, trend: [100_000, 150_000] });
    const audits = await rows<{ action: string }>(`SELECT action FROM audit_event WHERE action = 'target.write'`);
    expect(audits).toHaveLength(4);
  });

  it('shows the entries, the change log and what the caller may do, to the subject and to anyone up the chain', async () => {
    const own = await detail(org.reportA1, leadsA1);
    expect(own.entries.map((e) => [e.entryOn, e.value, e.note, e.enteredBy.displayName])).toEqual([
      ['2026-12-08', 150_000, 'Corrected', 'Report A1'],
      ['2026-12-07', 100_000, 'First week', 'Report A1'],
    ]);
    expect(own.changes.map((c) => c.summary)).toEqual(['Set the target']);
    expect(own.changes[0]?.actor?.displayName).toBe('Manager A');
    expect([own.canEdit, own.canEnter]).toEqual([false, true]);
    for (const above of [org.managerA, org.head, org.admin]) {
      const seen = await detail(above, leadsA1);
      expect(seen.target.id).toBe(leadsA1);
      expect([seen.canEdit, seen.canEnter]).toEqual([true, true]);
    }
  });

  it('lets a manager add an entry for a report, and records who did', async () => {
    await enter(org.managerA, leadsA2, '2026-12-08', 400_000);
    const seen = await detail(org.reportA2, leadsA2);
    expect(seen.entries[0]?.enteredBy.displayName).toBe('Manager A');
    expect(seen.target).toMatchObject({ achievementPercent: 40, pace: 'ahead' });
  });

  it('lists a manager every report target, an admin everyone, and filters an admin by department', async () => {
    const managerView = await call<WsTargetTeam>(targetsEndpoints, 'API-221', await as(org.managerA));
    expect(managerView.items.map((t) => t.subject.displayName)).toEqual(['Report A1', 'Report A2']);
    const headView = await call<WsTargetTeam>(targetsEndpoints, 'API-221', await as(org.head));
    expect(headView.items).toHaveLength(2);
    const other = await create(org.managerB, [org.reportB1.id], { metricName: 'Spend', unit: 'currency', direction: 'lower', aggregation: 'sum', targetValue: 500_000_000 });
    expect(other.ids).toHaveLength(1);
    const adminView = await call<WsTargetTeam>(targetsEndpoints, 'API-221', await as(org.admin));
    expect(adminView.items).toHaveLength(3);
    const filtered = await call<WsTargetTeam>(targetsEndpoints, 'API-221', await as(org.admin), { query: { departmentId: org.departments.b } });
    expect(filtered.items.map((t) => t.subject.displayName)).toEqual(['Report B1']);
    expect(filtered.items[0]).toMatchObject({ unit: 'currency', direction: 'lower', actualValue: null });
  });

  it('edits a target, logs what changed, and refuses a second target with the same metric and period', async () => {
    await call(targetsEndpoints, 'API-225', await as(org.head), {
      params: { id: leadsA1 },
      body: { ...LEADS, metricName: 'Qualified leads', targetValue: 500_000 },
    });
    const seen = await detail(org.managerA, leadsA1);
    expect(seen.target).toMatchObject({ metricName: 'Qualified leads', targetValue: 500_000, achievementPercent: 50, pace: 'ahead' });
    expect(seen.changes[0]?.summary).toBe('Changed the metric name and the target value');
    expect(seen.changes[0]?.actor?.displayName).toBe('Department Head A');
    await expect(create(org.managerA, [org.reportA1.id], { metricName: 'QUALIFIED LEADS' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('keeps a period from being changed to one that leaves an entry outside it', async () => {
    await expect(
      call(targetsEndpoints, 'API-225', await as(org.managerA), { params: { id: leadsA2 }, body: { ...LEADS, periodFrom: '2026-12-09' } }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await call(targetsEndpoints, 'API-225', await as(org.managerA), { params: { id: leadsA2 }, body: { ...LEADS, periodTo: '2027-01-15', periodLabel: 'Dec to mid Jan' } });
    expect((await detail(org.managerA, leadsA2)).target).toMatchObject({ periodLabel: 'Dec to mid Jan', periodTo: '2027-01-15' });
  });

  it('archives a target: it leaves the current list, keeps its entries, and takes no more', async () => {
    await call(targetsEndpoints, 'API-226', await as(org.managerA), { params: { id: leadsA1 } });
    const current = await call<WsTargetMine>(targetsEndpoints, 'API-220', await as(org.reportA1));
    expect(current.items).toEqual([]);
    const archived = await call<WsTargetMine>(targetsEndpoints, 'API-220', await as(org.reportA1), { query: { scope: 'archived' } });
    expect(archived.items.map((t) => [t.id, t.entryCount])).toEqual([[leadsA1, 2]]);
    await expect(enter(org.reportA1, leadsA1, '2026-12-09', 1)).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    await expect(call(targetsEndpoints, 'API-226', await as(org.managerA), { params: { id: leadsA1 } })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
    await expect(call(targetsEndpoints, 'API-225', await as(org.managerA), { params: { id: leadsA1 }, body: LEADS })).rejects.toMatchObject({ code: 'CONFLICT_STATE' });
  });

  it('keeps a target whose period has ended in the past list, not the current one', async () => {
    const [id] = (await create(org.managerA, [org.reportA2.id], { metricName: 'Old metric', periodLabel: 'October 2026', periodFrom: '2026-10-01', periodTo: '2026-10-31' })).ids as [string];
    const past = await call<WsTargetMine>(targetsEndpoints, 'API-220', await as(org.reportA2), { query: { scope: 'past' } });
    expect(past.items.map((t) => [t.id, t.elapsedPercent, t.entryDue])).toEqual([[id, 100, false]]);
    expect((await call<WsTargetMine>(targetsEndpoints, 'API-220', await as(org.reportA2))).items.map((t) => t.id)).toEqual([leadsA2]);
  });
});

describe('what a stranger gets', () => {
  let target = '';
  beforeAll(async () => {
    [target] = (await create(org.managerA, [org.reportA2.id], { metricName: 'Closed deals', periodLabel: 'Q4 2026', periodFrom: '2026-10-01', periodTo: '2026-12-31' })).ids as [string];
    await enter(org.reportA2, target, '2026-12-01', 5_000, 'A private-looking note');
  });

  it("does not know a target exists to a manager of another team, or to a person's peer", async () => {
    for (const stranger of [org.managerB, org.reportB1, org.reportA1]) {
      await expect(detail(stranger, target), 'detail').rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(enter(stranger, target, '2026-12-02', 1), 'entry').rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(call(targetsEndpoints, 'API-225', await as(stranger), { params: { id: target }, body: LEADS }), 'update').rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(call(targetsEndpoints, 'API-226', await as(stranger), { params: { id: target } }), 'archive').rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
    // and an id that was never made looks the same
    await expect(detail(org.managerB, '00000000-0000-4000-8000-000000000001')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it("keeps it out of a stranger's lists and offers a stranger nobody to set targets for", async () => {
    for (const stranger of [org.managerB, org.reportB1, org.reportA1]) {
      const mine = await call<WsTargetMine>(targetsEndpoints, 'API-220', await as(stranger));
      expect(mine.items.map((t) => t.id)).not.toContain(target);
      const team = await call<WsTargetTeam>(targetsEndpoints, 'API-221', await as(stranger));
      expect(team.items.map((t) => t.id)).not.toContain(target);
    }
    expect((await call<WsTargetTeam>(targetsEndpoints, 'API-221', await as(org.reportB1))).items).toEqual([]);
    expect((await call<WsTargetSubjects>(targetsEndpoints, 'API-222', await as(org.reportB1))).items).toEqual([]);
    const forB = await call<WsTargetSubjects>(targetsEndpoints, 'API-222', await as(org.managerB));
    expect(forB.items.map((p) => p.displayName)).toEqual(['Report B1']);
  });

  it('refuses setting a target for someone outside the chain, and for yourself', async () => {
    await expect(create(org.managerB, [org.reportA1.id])).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(create(org.managerB, [org.reportB1.id, org.reportA1.id], { metricName: 'Mixed' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(create(org.reportA1, [org.reportA1.id], { metricName: 'Own' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(create(org.reportA1, [org.reportA2.id], { metricName: 'Peer' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await rows(`SELECT id FROM ws_target WHERE metric_name IN ('Mixed','Own','Peer')`)).toEqual([]);
  });

  it('lets the subject read and enter but not change or archive their own target', async () => {
    await expect(call(targetsEndpoints, 'API-225', await as(org.reportA2), { params: { id: target }, body: LEADS })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(call(targetsEndpoints, 'API-226', await as(org.reportA2), { params: { id: target } })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect((await enter(org.reportA2, target, '2026-12-02', 7_000)).replaced).toBe(false);
  });

  it('does not change what a read answers while an admin views as the person: the actor is that person', async () => {
    const ctx = { ...(await org.ctx(org.reportA2)), viewAs: { adminPersonId: org.admin.id, adminPersonRef: 'ref-admin', adminDisplayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2026-12-09T05:30:00.000Z' } } as Awaited<ReturnType<TestOrg['ctx']>>;
    const seen = await call<WsTargetDetail>(targetsEndpoints, 'API-223', ctx, { params: { id: target } });
    expect(seen.entries.map((e) => e.entryOn)).toEqual(['2026-12-02', '2026-12-01']);
    await expect(call(targetsEndpoints, 'API-223', { ...ctx, actor: { ...ctx.actor, personId: org.reportB1.id } }, { params: { id: target } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('what the server refuses to take from the body', () => {
  it('keeps entries inside the period and out of the future', async () => {
    const [id] = (await create(org.managerA, [org.reportA1.id], { metricName: 'Calls made', periodLabel: 'Next month', periodFrom: '2026-12-01', periodTo: '2026-12-31' })).ids as [string];
    await expect(enter(org.reportA1, id, '2026-11-30', 1)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(enter(org.reportA1, id, '2026-12-10', 1)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect((await enter(org.reportA1, id, TODAY, 1)).replaced).toBe(false);
    await expect(call(targetsEndpoints, 'API-227', await as(org.reportA1), { params: { id }, body: { entryOn: TODAY, value: -1 } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(call(targetsEndpoints, 'API-227', await as(org.reportA1), { params: { id }, body: { entryOn: TODAY, value: 1, note: 'x'.repeat(501) } })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('refuses a period that ends before it starts or runs past 400 days, a zero target, and an unknown or departed person', async () => {
    await expect(create(org.managerA, [org.reportA1.id], { metricName: 'Backwards', periodFrom: '2026-12-31', periodTo: '2026-12-01' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(create(org.managerA, [org.reportA1.id], { metricName: 'Long', periodFrom: '2026-01-01', periodTo: '2027-12-31' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(create(org.managerA, [org.reportA1.id], { metricName: 'Zero', targetValue: 0 })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(create(org.managerA, [], { metricName: 'Nobody' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(create(org.admin, ['00000000-0000-4000-8000-000000000009'], { metricName: 'Ghost' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('sets a target for the most people one request allows, as one write', async () => {
    const people = await Promise.all(Array.from({ length: 23 }, (_, index) => addPerson(`Media Buyer ${index + 1}`, { managerId: org.managerA.id, departmentId: org.departments.a })));
    const everyone = [org.reportA1.id, org.reportA2.id, ...people.map((person) => person.id)];
    expect(everyone).toHaveLength(25);
    const made = await create(org.managerA, everyone, { metricName: 'Whole team' });
    expect(made.ids).toHaveLength(25);
    expect(await rows(`SELECT id FROM ws_target WHERE metric_name = 'Whole team'`)).toHaveLength(25);
    expect(await rows(`SELECT id FROM ws_activity WHERE entity_kind = 'target' AND entity_id IN (SELECT value FROM json_each(?))`, JSON.stringify(made.ids))).toHaveLength(25);
    await expect(
      call(targetsEndpoints, 'API-224', await as(org.managerA), { body: { ...LEADS, metricName: 'Too many', subjectPersonIds: [...everyone, org.managerB.id] } }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('lets an admin set a target for anyone, including a person with no manager of their own', async () => {
    const made = await create(org.admin, [org.head.id, org.reportB1.id], { metricName: 'Admin set' });
    expect(made.ids).toHaveLength(2);
    expect((await detail(org.head, made.ids[0] ?? '')).canEdit).toBe(false);
    expect((await call<WsTargetSubjects>(targetsEndpoints, 'API-222', await as(org.admin))).items.length).toBeGreaterThanOrEqual(7);
  });
});

// Found in review: each case is one a first pass missed or did not pin down.
describe('review: who else is refused, and what the lists leave out', () => {
  let managersOwn = '';
  beforeAll(async () => {
    [managersOwn] = (await create(org.head, [org.managerA.id], { metricName: 'Team revenue', periodLabel: 'Review month' })).ids as [string];
  });

  it("keeps a manager's own target from their report: read, entry, edit and archive all answer NOT_FOUND", async () => {
    await expect(detail(org.reportA1, managersOwn)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(enter(org.reportA1, managersOwn, TODAY, 1)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(call(targetsEndpoints, 'API-225', await as(org.reportA1), { params: { id: managersOwn }, body: LEADS })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(call(targetsEndpoints, 'API-226', await as(org.reportA1), { params: { id: managersOwn } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const team = await call<WsTargetTeam>(targetsEndpoints, 'API-221', await as(org.reportA1));
    expect(team.items.map((t) => t.id)).not.toContain(managersOwn);
  });

  it('gives a dotted-line manager and a manager whose line has ended no basis', async () => {
    const dotted = await addPerson('Media Buyer Dotted', { managerId: org.managerA.id, departmentId: org.departments.a });
    await addLine(dotted.id, org.managerB.id, { kind: 'dotted' });
    const moved = await addPerson('Media Buyer Moved', { departmentId: org.departments.a });
    await addLine(moved.id, org.managerB.id, { validFrom: '2025-01-01', validTo: '2026-06-01' });
    await addLine(moved.id, org.managerA.id, { validFrom: '2026-06-01' });
    const ids = (await create(org.managerA, [dotted.id, moved.id], { metricName: 'Creatives shipped' })).ids;
    for (const id of ids) {
      await expect(detail(org.managerB, id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await expect(enter(org.managerB, id, TODAY, 1)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    }
    await expect(create(org.managerB, [dotted.id], { metricName: 'Dotted set' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(create(org.managerB, [moved.id], { metricName: 'Old line set' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const subjects = await call<WsTargetSubjects>(targetsEndpoints, 'API-222', await as(org.managerB));
    expect(subjects.items.map((p) => p.id)).not.toContain(dotted.id);
    expect(subjects.items.map((p) => p.id)).not.toContain(moved.id);
  });

  it('refuses an admin a target for a person who has left, and lets a bootstrap admin set and fill one of their own', async () => {
    const gone = await addPerson('Former Media Buyer', { status: 'exited', managerId: org.managerA.id });
    await expect(create(org.admin, [gone.id], { metricName: 'After leaving' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(create(org.managerA, [gone.id], { metricName: 'After leaving' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const [own] = (await create(org.admin, [org.admin.id], { metricName: 'Hiring pipeline' })).ids as [string];
    expect((await enter(org.admin, own, TODAY, 3_000)).replaced).toBe(false);
    expect(await detail(org.admin, own)).toMatchObject({ canEdit: true, canEnter: true, target: { actualValue: 3_000 } });
  });

  it('treats a period name that differs only in capitals as the same period', async () => {
    await create(org.managerB, [org.reportB1.id], { metricName: 'Case check', periodLabel: 'January 2027', periodFrom: '2027-01-01', periodTo: '2027-01-31' });
    await expect(
      create(org.managerB, [org.reportB1.id], { metricName: 'case check', periodLabel: 'JANUARY 2027', periodFrom: '2027-01-01', periodTo: '2027-01-31' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it("leaves an archived department out of the admin's filter list", async () => {
    const closed = await addDepartment('Closed Department');
    await rows('UPDATE org_unit SET archived = 1, version = version + 1 WHERE id = ?', closed);
    const team = await call<WsTargetTeam>(targetsEndpoints, 'API-221', await as(org.admin));
    expect(team.departments.map((d) => d.name)).toEqual(['Department A', 'Department B']);
  });
});
