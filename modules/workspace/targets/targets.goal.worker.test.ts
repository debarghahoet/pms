// A target that counts toward a goal, at handler level on a database as production starts: the link set on create, changed and
// cleared on update, each refusal with its code, the eligible-goals read the form uses, the link on every read, and what the goal
// shows of it: its progress (the target's achievement is part of it, and rolls up) and a list of targets that only names those the
// caller may read. People are role labels: see createTestOrg() in ../core/testkit.ts.
import type { WsOkrObjectiveDetail, WsOkrWritten, WsTarget, WsTargetDetail, WsTargetGoalChoices, WsTargetMine, WsTargetTeam } from '@pms/contracts/api';
import { beforeAll, describe, expect, it } from 'vitest';
import { call, createTestOrg, rows, type TestOrg } from '../core/testkit.ts';
import { okrEndpoints } from '../okr/endpoints.ts';
import { targetsEndpoints } from './endpoints.ts';

let org: TestOrg;
type Who = Parameters<TestOrg['ctx']>[0];
const PERIOD = '2026-Q4';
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

const goals = async <T>(who: Who, id: string, input: { params?: Record<string, string>; query?: Record<string, string>; body?: unknown } = {}): Promise<T> => call<T>(okrEndpoints, id, await org.ctx(who), input);
const targets = async <T>(who: Who, id: string, input: { params?: Record<string, string>; query?: Record<string, string>; body?: unknown } = {}): Promise<T> => call<T>(targetsEndpoints, id, await org.ctx(who), input);
const create = (who: Who, subjects: readonly string[], more: Record<string, unknown> = {}) => targets<{ ids: string[] }>(who, 'API-224', { body: { ...LEADS, subjectPersonIds: subjects, ...more } });
const update = (who: Who, id: string, more: Record<string, unknown> = {}) => targets<{ id: string }>(who, 'API-225', { params: { id }, body: { ...LEADS, ...more } });
const choices = async (who: Who, subjects: readonly string[], from: string = LEADS.periodFrom, to: string = LEADS.periodTo): Promise<string[]> =>
  (await targets<WsTargetGoalChoices>(who, 'API-228', { query: { subjectPersonIds: subjects.join(','), periodFrom: from, periodTo: to } })).items.map((g) => g.title);
const refusedWith = (promise: Promise<unknown>, code: string) =>
  expect(promise).rejects.toMatchObject({ code: 'VALIDATION_FAILED', details: { fields: ['objectiveId'], code } });
const goalOf = async (who: Who, id: string) => (await targets<WsTargetDetail>(who, 'API-223', { params: { id } })).target.goal;
const progressOf = async (who: Who, id: string) => (await goals<WsOkrObjectiveDetail>(who, 'API-202', { params: { id } })).objective.progress;

let company = '';
let deptA = '';
let deptB = '';
let personalA1 = '';
let personalA2Draft = '';
let closedCompany = '';
let lastQuarter = '';
let nextYear = '';

beforeAll(async () => {
  org = await createTestOrg();
  const make = async (who: Who, body: Record<string, unknown>) => (await goals<WsOkrWritten>(who, 'API-201', { body })).id;
  company = await make(org.admin, { level: 'company', periodKey: PERIOD, title: 'Grow the business' });
  deptA = await make(org.managerA, { level: 'department', periodKey: PERIOD, title: 'Faster delivery', orgUnitId: org.departments.a, parentObjectiveId: company });
  deptB = await make(org.managerB, { level: 'department', periodKey: PERIOD, title: 'Better support', orgUnitId: org.departments.b, parentObjectiveId: company });
  // a personal goal of Report A1, aligned to Faster delivery, submitted and approved
  personalA1 = await make(org.reportA1, { level: 'individual', periodKey: PERIOD, title: 'Ship the billing rewrite', parentObjectiveId: deptA, weight: 100 });
  await goals(org.reportA1, 'API-204', { params: { id: personalA1 } });
  await goals(org.managerA, 'API-205', { params: { id: personalA1 }, body: { decision: 'approve' } });
  // a draft of Report A2's: nobody else may read it
  personalA2Draft = await make(org.reportA2, { level: 'individual', periodKey: PERIOD, title: 'Private plans', weight: 100 });
  closedCompany = await make(org.admin, { level: 'company', periodKey: PERIOD, title: 'Wound up early' });
  await goals(org.admin, 'API-206', { params: { id: closedCompany }, body: { state: 'closed' } });
  lastQuarter = await make(org.admin, { level: 'company', periodKey: '2026-Q3', title: 'Last quarter goal' });
  nextYear = await make(org.admin, { level: 'company', periodKey: '2027-Q1', title: 'Next year goal' });
});

describe('the goals a target may count toward', () => {
  it('are the company goals, the department goals and the person’s own, active and in the period', async () => {
    expect(await choices(org.managerA, [org.reportA1.id])).toEqual(['Grow the business', 'Faster delivery', 'Ship the billing rewrite']);
    const list = (await targets<WsTargetGoalChoices>(org.managerA, 'API-228', { query: { subjectPersonIds: org.reportA1.id, periodFrom: LEADS.periodFrom, periodTo: LEADS.periodTo } })).items;
    expect(list.map((g) => [g.level, g.departmentName, g.periodKey])).toEqual([
      ['company', null, PERIOD],
      ['department', 'Department A', PERIOD],
      ['individual', null, PERIOD],
    ]);
  });

  it('leave out the other department’s, another person’s, a draft, a closed goal and goals of other quarters', async () => {
    const titles = await choices(org.managerA, [org.reportA1.id]);
    for (const left of ['Better support', 'Private plans', 'Wound up early', 'Last quarter goal', 'Next year goal']) expect(titles).not.toContain(left);
  });

  it('suit every person the target is for: no personal goal for two people, only the company’s for two departments', async () => {
    expect(await choices(org.managerA, [org.reportA1.id, org.reportA2.id])).toEqual(['Grow the business', 'Faster delivery']);
    expect(await choices(org.admin, [org.reportA1.id, org.reportB1.id])).toEqual(['Grow the business']);
  });

  it('follow the period: a quarter that overlaps it counts, one that does not is left out', async () => {
    expect(await choices(org.managerA, [org.reportA1.id], '2026-09-15', '2026-10-15')).toContain('Last quarter goal');
    expect(await choices(org.managerA, [org.reportA1.id], '2026-09-15', '2026-10-15')).toContain('Faster delivery');
    expect(await choices(org.managerA, [org.reportA1.id], '2027-01-10', '2027-01-20')).toEqual(['Next year goal']);
  });

  it('are asked only for people the caller may set targets for', async () => {
    await expect(targets(org.managerA, 'API-228', { query: { subjectPersonIds: org.reportB1.id, periodFrom: LEADS.periodFrom, periodTo: LEADS.periodTo } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(targets(org.reportA1, 'API-228', { query: { subjectPersonIds: org.reportA1.id, periodFrom: LEADS.periodFrom, periodTo: LEADS.periodTo } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('the link on a target', () => {
  let target = '';

  it('is optional: a target made without a goal has none, and is read with null', async () => {
    const [plain] = (await create(org.managerA, [org.reportA2.id])).ids as [string];
    expect(await goalOf(org.reportA2, plain)).toBeNull();
    expect((await rows<{ objective_id: string | null }>('SELECT objective_id FROM ws_target WHERE id = ?1', plain))[0]?.objective_id).toBeNull();
  });

  it('is set when the target is made, and read back as the goal’s id, title and level wherever the target is read', async () => {
    target = (await create(org.managerA, [org.reportA1.id], { metricName: 'Releases shipped', objectiveId: personalA1 })).ids[0] as string;
    const expected = { id: personalA1, title: 'Ship the billing rewrite', level: 'individual' };
    expect(await goalOf(org.reportA1, target)).toEqual(expected);
    expect(((await targets<WsTargetMine>(org.reportA1, 'API-220')).items.find((t: WsTarget) => t.id === target) as WsTarget).goal).toEqual(expected);
    expect(((await targets<WsTargetTeam>(org.managerA, 'API-221')).items.find((t: WsTarget) => t.id === target) as WsTarget).goal).toEqual(expected);
  });

  it('is changed on update, and left as it is when the update does not name it', async () => {
    await update(org.managerA, target, { metricName: 'Releases shipped', objectiveId: deptA });
    expect(await goalOf(org.managerA, target)).toEqual({ id: deptA, title: 'Faster delivery', level: 'department' });
    await update(org.managerA, target, { metricName: 'Releases shipped', targetValue: 2_000_000 });
    expect(await goalOf(org.managerA, target)).toMatchObject({ id: deptA });
    const log = await rows<{ summary: string }>(`SELECT summary FROM ws_activity WHERE entity_kind = 'target' AND entity_id = ?1 ORDER BY rowid`, target);
    expect(log.map((l) => l.summary)).toEqual(['Set the target', 'Changed the goal it counts toward', 'Changed the target value']);
  });

  it('is cleared with null, and clearing a link that is not there changes nothing', async () => {
    await update(org.managerA, target, { metricName: 'Releases shipped', targetValue: 2_000_000, objectiveId: null });
    expect(await goalOf(org.managerA, target)).toBeNull();
    const before = (await rows('SELECT * FROM ws_activity WHERE entity_id = ?1', target)).length;
    await update(org.managerA, target, { metricName: 'Releases shipped', targetValue: 2_000_000, objectiveId: null });
    expect((await rows('SELECT * FROM ws_activity WHERE entity_id = ?1', target)).length).toBe(before);
  });

  it('can be set or changed by whoever may edit the target, and by nobody else', async () => {
    await update(org.admin, target, { metricName: 'Releases shipped', targetValue: 2_000_000, objectiveId: company });
    expect(await goalOf(org.head, target)).toMatchObject({ id: company, level: 'company' });
    await expect(update(org.reportA1, target, { objectiveId: null })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(update(org.managerB, target, { objectiveId: null })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await goalOf(org.admin, target)).toMatchObject({ id: company });
  });

  it('moves with the period: a period that leaves the goal’s quarter is refused, one that stays in it is not', async () => {
    await expect(update(org.managerA, target, { metricName: 'Releases shipped', targetValue: 2_000_000, periodFrom: '2027-01-05', periodTo: '2027-01-30' })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      details: { fields: ['objectiveId'], code: 'goal_period' },
    });
    await update(org.managerA, target, { metricName: 'Releases shipped', targetValue: 2_000_000, periodFrom: '2026-11-01', periodTo: '2026-12-31', periodLabel: 'Nov to Dec' });
    expect(await goalOf(org.managerA, target)).toMatchObject({ id: company });
  });
});

describe('a goal that is refused, with the reason', () => {
  const set = (who: Who, subjects: readonly string[], objectiveId: string, more: Record<string, unknown> = {}) => create(who, subjects, { metricName: 'Calls made', objectiveId, ...more });

  it('is not found, whether it is not there or the caller may not read it (one answer for both)', async () => {
    await refusedWith(set(org.managerA, [org.reportA1.id], '0f1e2d3c-4b5a-4968-8776-655443322110'), 'goal_unknown');
    await refusedWith(set(org.managerA, [org.reportA2.id], personalA2Draft), 'goal_unknown'); // a draft only its owner reads
  });

  it('is not active', async () => {
    await refusedWith(set(org.managerA, [org.reportA1.id], closedCompany), 'goal_not_active');
  });

  it('is in a quarter that does not overlap the period', async () => {
    await refusedWith(set(org.managerA, [org.reportA1.id], lastQuarter), 'goal_period');
    await refusedWith(set(org.managerA, [org.reportA1.id], nextYear), 'goal_period');
  });

  it('is not one the person works toward: another department’s, or another person’s', async () => {
    await refusedWith(set(org.managerA, [org.reportA1.id], deptB), 'goal_not_theirs');
    await refusedWith(set(org.managerA, [org.reportA2.id], personalA1), 'goal_not_theirs');
    await refusedWith(set(org.managerA, [org.reportA1.id, org.reportA2.id], personalA1), 'goal_not_theirs'); // one of the two is not theirs
    await refusedWith(set(org.admin, [org.reportA1.id, org.reportB1.id], deptA), 'goal_not_theirs');
  });

  it('is refused on update the same way, and nothing is changed by a refusal', async () => {
    const [id] = (await create(org.managerA, [org.reportA1.id], { metricName: 'Demos held' })).ids as [string];
    await refusedWith(update(org.managerA, id, { metricName: 'Demos held', objectiveId: deptB }), 'goal_not_theirs');
    await refusedWith(update(org.managerA, id, { metricName: 'Demos held', objectiveId: closedCompany }), 'goal_not_active');
    expect(await goalOf(org.managerA, id)).toBeNull();
  });

  it('sends a clear code and no goal title in the refusal', async () => {
    const error = await set(org.managerA, [org.reportA1.id], deptB).catch((e: unknown) => e);
    expect(JSON.stringify((error as { details?: unknown }).details)).not.toContain('Better support');
  });
});

describe('what the goal shows', () => {
  let target = '';

  it('counts the target in its progress: its achievement up to 100, rolled up through the goals above it', async () => {
    expect([await progressOf(org.admin, personalA1), await progressOf(org.admin, deptA), await progressOf(org.admin, company)]).toEqual([0, 0, 0]);
    target = (await create(org.managerA, [org.reportA1.id], { metricName: 'Billing releases', objectiveId: personalA1 })).ids[0] as string;
    await targets(org.reportA1, 'API-227', { params: { id: target }, body: { entryOn: '2026-12-08', value: 250_000, note: '' } });
    // 25% of the target is 25% of the goal; the department's and the company's goals roll up from it (the company goal has two departments: B has none)
    expect(await progressOf(org.admin, personalA1)).toBe(25);
    expect(await progressOf(org.admin, deptA)).toBe(25);
    await targets(org.reportA1, 'API-227', { params: { id: target }, body: { entryOn: '2026-12-09', value: 2_000_000, note: '' } });
    expect(await progressOf(org.admin, personalA1)).toBe(100); // 225% of the target counts as 100
  });

  it('counts it in the lists, the weekly line and the progress of the goals as every reader sees them', async () => {
    const mine = await goals<{ items: { id: string; progress: number }[]; weekly: { all: (number | null)[] } }>(org.reportA1, 'API-200', { query: { view: 'mine', periodKey: PERIOD } });
    expect(mine.items.find((i) => i.id === personalA1)?.progress).toBe(100);
    expect(mine.weekly.all.at(-1)).toBe(100);
    const company2 = await goals<{ items: { id: string; progress: number }[] }>(org.reportB1, 'API-200', { query: { view: 'company', periodKey: PERIOD } });
    expect(company2.items.find((i) => i.id === company)?.progress).toBe(await progressOf(org.reportB1, company));
  });

  it('stops counting an archived target', async () => {
    await targets(org.managerA, 'API-226', { params: { id: target }, body: {} });
    expect(await progressOf(org.admin, personalA1)).toBe(0);
  });

  it('lists the targets that count toward it, but only those the caller may read; the progress counts them all', async () => {
    const [mineId] = (await create(org.managerA, [org.reportA1.id], { metricName: 'Reviews done', objectiveId: personalA1 })).ids as [string];
    const [otherId] = (await create(org.managerA, [org.reportA2.id], { metricName: 'Tickets closed', objectiveId: deptA })).ids as [string];
    const listed = async (who: Who, id: string) => {
      const got = await goals<WsOkrObjectiveDetail>(who, 'API-202', { params: { id } });
      return { names: got.targets.map((t) => t.metricName), count: got.targetCount };
    };
    expect(await listed(org.reportA1, personalA1)).toEqual({ names: ['Reviews done'], count: 1 });
    expect(await listed(org.managerA, personalA1)).toEqual({ names: ['Reviews done'], count: 1 });
    expect(await listed(org.reportB1, personalA1)).toEqual({ names: [], count: 1 }); // a peer reads the goal, not the target
    expect(await listed(org.reportA1, deptA)).toEqual({ names: [], count: 1 }); // Report A2’s target is not Report A1’s to read
    expect(await listed(org.reportA2, deptA)).toEqual({ names: ['Tickets closed'], count: 1 });
    expect(await listed(org.head, deptA)).toEqual({ names: ['Tickets closed'], count: 1 });
    expect(await listed(org.admin, deptA)).toEqual({ names: ['Tickets closed'], count: 1 });
    expect(mineId).not.toBe(otherId);
    const bar = (await goals<WsOkrObjectiveDetail>(org.managerA, 'API-202', { params: { id: personalA1 } })).targets[0];
    expect(bar).toMatchObject({ achievementPercent: 0, elapsedPercent: 29, pace: 'behind', subject: { displayName: 'Report A1' } });
  });

  it('does not name a goal on a target once the goal is one nobody but its owner may read', async () => {
    const [id] = (await create(org.managerB, [org.reportB1.id], { metricName: 'Tickets answered', objectiveId: deptB })).ids as [string];
    expect(await goalOf(org.managerB, id)).toMatchObject({ id: deptB });
    await rows(`UPDATE ws_objective SET state = 'cancelled', approval_state = 'draft' WHERE id = ?1`, deptB);
    expect(await goalOf(org.managerB, id)).toBeNull();
  });
});
