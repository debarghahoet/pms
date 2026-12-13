// Goals on a database as production starts (migrations only, no seed): the main flow end to end (an owner drafts a goal,
// submits it, a manager returns it, the owner changes and resubmits, the manager approves, key results take progress that
// rolls up the hierarchy, comments and the change log), and a stranger refused each kind of private data the module
// holds: a draft, its weights, its comments, updates and change log, and every write on it. Every person is synthetic.
import { beforeAll, describe, expect, it } from 'vitest';
import {
  type WsOkrActivity,
  type WsOkrComments,
  type WsOkrContext,
  type WsOkrList,
  type WsOkrObjectiveDetail,
  type WsOkrUpdates,
  type WsOkrWeight,
  type WsOkrWritten,
} from '@pms/contracts/api';
import { addPerson, call, createTestOrg, ctxFor, NOW, rows, type TestOrg } from '../core/testkit.ts';
import { okrEndpoints } from './endpoints.ts';

let org: TestOrg;
const PERIOD = '2026-Q4';

beforeAll(async () => {
  org = await createTestOrg();
});

type Who = Parameters<TestOrg['ctx']>[0];
const as = async (who: Who) => org.ctx(who);
const api = async <T>(who: Who, id: string, input: { params?: Record<string, string>; query?: Record<string, string>; body?: unknown } = {}): Promise<T> =>
  call<T>(okrEndpoints, id, await as(who), input);
const refused = (who: Who, id: string, code: string, input: { params?: Record<string, string>; query?: Record<string, string>; body?: unknown } = {}) =>
  expect(api(who, id, input)).rejects.toMatchObject({ code });
const detail = (who: Who, id: string) => api<WsOkrObjectiveDetail>(who, 'API-202', { params: { id } });
const list = (who: Who, view: string, extra: Record<string, string> = {}) => api<WsOkrList>(who, 'API-200', { query: { view, periodKey: PERIOD, ...extra } });

let company = '';
let department = '';
let draft = '';

describe('an empty database', () => {
  it('lists nothing and says what the caller may create', async () => {
    for (const view of ['mine', 'drafts', 'team', 'approvals', 'department', 'company', 'all']) {
      const got = await list(org.admin, view);
      expect(got.items, view).toEqual([]);
      expect(got.summary.total, view).toBe(0);
    }
    const adminContext = await api<WsOkrContext>(org.admin, 'API-217');
    expect(adminContext.currentPeriodKey).toBe(PERIOD);
    expect(adminContext.periods.map((p) => p.key)).toEqual(['2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4', '2027-Q1']);
    expect(adminContext.can).toEqual({ company: true, department: true, assign: true });
    expect(adminContext.departments.map((d) => d.name)).toEqual(['Department A', 'Department B']);

    const managerA = await api<WsOkrContext>(org.managerA, 'API-217');
    expect(managerA.can).toEqual({ company: false, department: true, assign: true });
    expect(managerA.departments.map((d) => d.id)).toEqual([org.departments.a]);
    const report = await api<WsOkrContext>(org.reportA1, 'API-217');
    expect(report.can).toEqual({ company: false, department: false, assign: false });
  });
});

describe('company and department objectives', () => {
  it('lets an admin set a company objective, and nobody else', async () => {
    await refused(org.managerA, 'API-201', 'FORBIDDEN', { body: { level: 'company', periodKey: PERIOD, title: 'Grow the business' } });
    const made = await api<WsOkrWritten>(org.admin, 'API-201', { body: { level: 'company', periodKey: PERIOD, title: 'Grow the business', description: 'The year in one line.' } });
    company = made.id;
    const got = await detail(org.reportB1, company); // goals are transparent: everyone reads a live one
    expect(got.objective).toMatchObject({ level: 'company', state: 'active', approvalState: 'not_required', progress: 0, periodFrom: '2026-10-01', periodTo: '2026-12-31', weight: 0 });
    expect(got.can).toMatchObject({ edit: false, alignChild: true, decide: false });
    expect((await detail(org.admin, company)).can).toMatchObject({ edit: true, changeState: true, addKeyResult: true });
  });

  it('lets a manager with reports in a department set its objectives, and refuses a manager of another one', async () => {
    const body = { level: 'department', periodKey: PERIOD, title: 'Faster delivery', orgUnitId: org.departments.a, parentObjectiveId: company };
    await refused(org.managerB, 'API-201', 'FORBIDDEN', { body });
    await refused(org.reportA1, 'API-201', 'FORBIDDEN', { body });
    await refused(org.managerA, 'API-201', 'VALIDATION_FAILED', { body: { ...body, orgUnitId: undefined } });
    await refused(org.managerA, 'API-201', 'VALIDATION_FAILED', { body: { ...body, parentObjectiveId: '0f1e2d3c-4b5a-4968-8776-655443322110' } });
    department = (await api<WsOkrWritten>(org.managerA, 'API-201', { body })).id;
    const got = await detail(org.reportB1, department);
    expect(got.parent).toMatchObject({ id: company, level: 'company' });
    expect(got.objective.orgUnit?.name).toBe('Department A');
    await refused(org.managerB, 'API-203', 'FORBIDDEN', { params: { id: department }, body: { title: 'Mine now' } });
    expect((await detail(org.head, department)).can.edit).toBe(true); // the head leads the department, with reports in it
    expect((await list(org.reportB1, 'department')).items.map((i) => i.title)).toEqual(['Faster delivery']);
    expect((await list(org.reportB1, 'company')).items.map((i) => i.title)).toEqual(['Grow the business']);
  });

  it('takes a parent at the same level, and refuses one in another quarter', async () => {
    const sibling = await api<WsOkrWritten>(org.managerA, 'API-201', { body: { level: 'department', periodKey: PERIOD, title: 'Quality', orgUnitId: org.departments.a } });
    // a goal is aligned to any readable active goal of its quarter, at any level: a department goal may be aligned to another
    const child = await api<WsOkrWritten>(org.managerA, 'API-201', { body: { level: 'department', periodKey: PERIOD, title: 'Child', orgUnitId: org.departments.a, parentObjectiveId: sibling.id } });
    expect((await detail(org.managerA, child.id)).parent).toMatchObject({ id: sibling.id, level: 'department' });
    await refused(org.managerA, 'API-201', 'VALIDATION_FAILED', { body: { level: 'department', periodKey: '2027-Q1', title: 'Child', orgUnitId: org.departments.a, parentObjectiveId: company } });
    await refused(org.managerA, 'API-203', 'FORBIDDEN', { params: { id: company }, body: { title: 'Not mine to edit' } }); // readable, not writable
    await api(org.managerA, 'API-206', { params: { id: child.id }, body: { state: 'cancelled' } });
    await api(org.managerA, 'API-206', { params: { id: sibling.id }, body: { state: 'cancelled' } });
    expect((await list(org.managerA, 'department')).items.map((i) => i.title)).toEqual(['Faster delivery']); // cancelled ones are not listed
  });
});

describe('an individual objective, from draft to approved', () => {
  it('starts as its owner’s draft, with its weight checked against 100', async () => {
    const body = { level: 'individual', periodKey: PERIOD, title: 'Ship the billing rewrite', parentObjectiveId: department, weight: 60 };
    draft = (await api<WsOkrWritten>(org.reportA1, 'API-201', { body })).id;
    await refused(org.reportA1, 'API-201', 'VALIDATION_FAILED', { body: { ...body, title: 'Too much', weight: 50 } });
    const got = await detail(org.reportA1, draft);
    expect(got.objective).toMatchObject({ state: 'draft', approvalState: 'draft', weight: 60, owner: { id: org.reportA1.id } });
    expect(got.can).toMatchObject({ edit: true, submit: true, decide: false, addKeyResult: true });
    expect(got.weight).toEqual({ assigned: 60, remaining: 40 });
    const mine = await list(org.reportA1, 'drafts');
    expect(mine.items.map((i) => i.id)).toEqual([draft]);
    const goals = await list(org.reportA1, 'mine');
    expect(goals.items).toEqual([]);
    expect(goals.summary.weightTotal).toBe(60); // a draft counts towards the 100
    expect((await api<WsOkrWeight>(org.reportA1, 'API-216', { query: { personId: org.reportA1.id, periodKey: PERIOD, exceptId: draft } })).remaining).toBe(100);
  });

  it('is private to a stranger in every way: reads, aggregates, and every write give NOT_FOUND', async () => {
    const add = { title: 'Sneaky', metric: 'number', targetValue: 10000 };
    // a key result on the hidden draft is as hidden as the draft: reading, editing, removing and updating it are all NOT_FOUND
    const hidden = (await api<WsOkrWritten>(org.reportA1, 'API-207', { params: { id: draft }, body: { title: 'Hidden key result', metric: 'number', targetValue: 10_000 } })).id;
    for (const stranger of [org.reportB1, org.managerB, org.reportA2, org.managerA, org.head]) {
      const id = { params: { id: draft } };
      await refused(stranger, 'API-202', 'NOT_FOUND', id);
      await refused(stranger, 'API-211', 'NOT_FOUND', id);
      await refused(stranger, 'API-212', 'NOT_FOUND', id);
      await refused(stranger, 'API-215', 'NOT_FOUND', id);
      await refused(stranger, 'API-203', 'NOT_FOUND', { ...id, body: { title: 'Hijacked' } });
      await refused(stranger, 'API-204', 'NOT_FOUND', id);
      await refused(stranger, 'API-205', 'NOT_FOUND', { ...id, body: { decision: 'approve' } });
      await refused(stranger, 'API-206', 'NOT_FOUND', { ...id, body: { state: 'cancelled' } });
      await refused(stranger, 'API-207', 'NOT_FOUND', { ...id, body: add });
      await refused(stranger, 'API-213', 'NOT_FOUND', { ...id, body: { body: 'Hello' } });
      await refused(stranger, 'API-208', 'NOT_FOUND', { params: { id: hidden }, body: { title: 'Hijacked' } });
      await refused(stranger, 'API-209', 'NOT_FOUND', { params: { id: hidden } });
      await refused(stranger, 'API-210', 'NOT_FOUND', { params: { id: hidden }, body: { value: 5000, status: 'on_track' } });
      for (const view of ['all', 'team', 'approvals', 'mine', 'department']) {
        expect((await list(stranger, view)).items.map((i) => i.id), `${view} for a stranger`).not.toContain(draft);
      }
    }
    // the draft is not in anyone's roll-up, and not in the department's child count
    expect((await detail(org.reportB1, department)).children).toEqual([]);
    expect((await detail(org.reportB1, department)).objective.childCount).toBe(0);
    // another person's weights are not for a stranger; their manager chain and admins may know them
    await refused(org.reportB1, 'API-216', 'NOT_FOUND', { query: { personId: org.reportA1.id, periodKey: PERIOD } });
    await refused(org.managerB, 'API-216', 'NOT_FOUND', { query: { personId: org.reportA1.id, periodKey: PERIOD } });
    expect((await api<WsOkrWeight>(org.managerA, 'API-216', { query: { personId: org.reportA1.id, periodKey: PERIOD } })).assigned).toBe(60);
    expect((await api<WsOkrWeight>(org.admin, 'API-216', { query: { personId: org.reportA1.id, periodKey: PERIOD } })).assigned).toBe(60);
    // not even the admin sees an unsubmitted draft
    await refused(org.admin, 'API-202', 'NOT_FOUND', { params: { id: draft } });
    await refused(org.admin, 'API-210', 'NOT_FOUND', { params: { id: hidden }, body: { value: 5000, status: 'on_track' } });
    await api(org.reportA1, 'API-209', { params: { id: hidden } }); // out of the way of the flow below
  });

  it('can not be submitted by anyone but its owner, nor decided before it is submitted', async () => {
    await refused(org.reportA1, 'API-205', 'FORBIDDEN', { params: { id: draft }, body: { decision: 'approve' } }); // the owner is no approver
    await refused(org.reportA1, 'API-206', 'CONFLICT_STATE', { params: { id: draft }, body: { state: 'closed' } });
    await api(org.reportA1, 'API-204', { params: { id: draft } });
    await refused(org.reportA1, 'API-204', 'CONFLICT_STATE', { params: { id: draft } }); // already submitted
    await refused(org.reportA1, 'API-203', 'CONFLICT_STATE', { params: { id: draft }, body: { title: 'Changed while waiting' } });
  });

  it('shows a submitted draft to the owner’s manager chain and to admins, and to nobody else', async () => {
    for (const approver of [org.managerA, org.head, org.admin]) {
      const got = await detail(approver, draft);
      expect(got.objective.approvalState, 'seen by an approver').toBe('submitted');
      expect(got.can.decide).toBe(true);
      expect((await list(approver, 'approvals')).items.map((i) => i.id)).toEqual([draft]);
    }
    for (const stranger of [org.reportB1, org.managerB, org.reportA2]) {
      await refused(stranger, 'API-202', 'NOT_FOUND', { params: { id: draft } });
      expect((await list(stranger, 'approvals')).items).toEqual([]);
    }
    await refused(org.reportA2, 'API-205', 'NOT_FOUND', { params: { id: draft }, body: { decision: 'approve' } });
    await refused(org.managerB, 'API-205', 'NOT_FOUND', { params: { id: draft }, body: { decision: 'approve' } });
  });

  it('is returned with a note, changed by its owner, resubmitted and approved', async () => {
    await refused(org.managerA, 'API-205', 'VALIDATION_FAILED', { params: { id: draft }, body: { decision: 'return' } }); // a return needs its note
    await api(org.managerA, 'API-205', { params: { id: draft }, body: { decision: 'return', note: 'Make the target measurable.' } });
    const returned = await detail(org.reportA1, draft);
    expect(returned.objective).toMatchObject({ state: 'draft', approvalState: 'returned', decisionNote: 'Make the target measurable.' });
    expect(returned.can).toMatchObject({ edit: true, submit: true });
    await refused(org.managerA, 'API-205', 'NOT_FOUND', { params: { id: draft }, body: { decision: 'approve' } }); // a returned draft is its owner's again, until resubmitted
    await api(org.reportA1, 'API-203', { params: { id: draft }, body: { title: 'Ship the billing rewrite by December', weight: 70 } });
    await api(org.reportA1, 'API-207', { params: { id: draft }, body: { title: 'Invoices created by the new service', metric: 'number', unit: 'invoices', targetValue: 200_000, startValue: 0 } });
    await api(org.reportA1, 'API-204', { params: { id: draft } });
    expect((await list(org.managerA, 'approvals')).items).toHaveLength(1);
    await api(org.managerA, 'API-205', { params: { id: draft }, body: { decision: 'approve' } });
    const live = await detail(org.reportB1, draft); // approved: now everyone reads it
    expect(live.objective).toMatchObject({ state: 'active', approvalState: 'approved', title: 'Ship the billing rewrite by December', weight: 70 });
    expect((await list(org.managerA, 'approvals')).items).toEqual([]);
    expect((await list(org.reportA1, 'mine')).items.map((i) => i.id)).toEqual([draft]);
    expect((await list(org.managerA, 'team')).items.map((i) => i.id)).toEqual([draft]);
    expect((await list(org.reportB1, 'team')).items).toEqual([]);
    expect((await list(org.reportB1, 'all')).items.map((i) => i.level)).toEqual(['company', 'department', 'individual']);
  });
});

describe('key results and progress', () => {
  let kr = '';
  it('are added by those who may edit the objective, and by nobody who may only read it', async () => {
    kr = (await detail(org.reportA1, draft)).keyResults[0]?.id ?? '';
    expect(kr).not.toBe('');
    const body = { title: 'Another', metric: 'number', targetValue: 10_000 };
    await refused(org.reportB1, 'API-207', 'FORBIDDEN', { params: { id: draft }, body });
    await refused(org.managerB, 'API-208', 'FORBIDDEN', { params: { id: kr }, body: { title: 'Mine' } });
    await refused(org.reportA1, 'API-207', 'VALIDATION_FAILED', { params: { id: draft }, body: { title: 'Flat', metric: 'number', startValue: 5000, targetValue: 5000 } });
    await refused(org.reportA1, 'API-207', 'VALIDATION_FAILED', { params: { id: draft }, body: { title: 'No target', metric: 'currency' } });
    const milestone = await api<WsOkrWritten>(org.managerA, 'API-207', { params: { id: draft }, body: { title: 'Launch the new invoice page', metric: 'boolean', weight: 1000, dueOn: '2026-12-15' } });
    const got = await detail(org.reportA1, draft);
    expect(got.keyResults.map((k) => [k.title, k.metric, k.startValue, k.targetValue, k.weight])).toEqual([
      ['Invoices created by the new service', 'number', 0, 200_000, 1000],
      ['Launch the new invoice page', 'boolean', 0, 1000, 1000],
    ]);
    expect(milestone.id).toBe(got.keyResults[1]?.id);
  });

  it('take an update from the key result’s owner, the objective’s owner or their chain, or an admin, but nobody else', async () => {
    const body = { value: 100_000, status: 'at_risk', note: 'Half the volume is on the new service.' };
    await refused(org.reportB1, 'API-210', 'FORBIDDEN', { params: { id: kr }, body });
    await refused(org.managerB, 'API-210', 'FORBIDDEN', { params: { id: kr }, body });
    await refused(org.reportA1, 'API-210', 'VALIDATION_FAILED', { params: { id: (await detail(org.reportA1, draft)).keyResults[1]?.id ?? '' }, body: { value: 500, status: 'on_track' } }); // a yes/no is 0 or 1
    await api(org.reportA1, 'API-210', { params: { id: kr }, body });
    const got = await detail(org.reportB1, draft);
    expect(got.keyResults[0]).toMatchObject({ currentValue: 100_000, progress: 50, status: 'at_risk', canUpdate: false });
    expect(got.objective).toMatchObject({ progress: 25, status: 'at_risk', keyResultCount: 2 }); // (50 + 0) / 2: equal weights
    expect((await detail(org.reportA1, draft)).keyResults[0]?.canUpdate).toBe(true);
    await api(org.managerA, 'API-210', { params: { id: (await detail(org.reportA1, draft)).keyResults[1]?.id ?? '' }, body: { value: 1000, status: 'on_track' } });
    await api(org.admin, 'API-210', { params: { id: kr }, body: { value: 300_000, status: 'on_track', note: 'Above target.' } });
    const done = await detail(org.reportB1, draft);
    expect(done.objective).toMatchObject({ progress: 100, status: 'on_track' }); // clamped, and the worst latest status of its key results
    // and rolls up: the department has no key results of its own, so it is the mean of its aligned children
    expect((await detail(org.reportB1, department)).objective).toMatchObject({ progress: 100, childCount: 1 });
    expect((await detail(org.reportB1, company)).objective.progress).toBe(100);
  });

  it('keep every update as history, newest first, for anyone who may read the objective', async () => {
    const updates = await api<WsOkrUpdates>(org.reportB1, 'API-211', { params: { id: draft } });
    expect(updates.items.map((u) => [u.keyResultTitle, u.value, u.status])).toEqual([
      ['Invoices created by the new service', 300_000, 'on_track'],
      ['Launch the new invoice page', 1000, 'on_track'],
      ['Invoices created by the new service', 100_000, 'at_risk'],
    ]);
    expect(updates.items[2]?.note).toBe('Half the volume is on the new service.');
    expect(updates.items[2]?.author.displayName).toBe('Report A1');
  });

  it('only take updates while the objective is active, and a removed one takes none', async () => {
    await api(org.managerA, 'API-206', { params: { id: draft }, body: { state: 'closed' } });
    await refused(org.reportA1, 'API-210', 'CONFLICT_STATE', { params: { id: kr }, body: { value: 1, status: 'on_track' } });
    await refused(org.reportA1, 'API-207', 'CONFLICT_STATE', { params: { id: draft }, body: { title: 'Late', metric: 'number', targetValue: 5000 } });
    await api(org.managerA, 'API-206', { params: { id: draft }, body: { state: 'active' } });
    await api(org.reportA1, 'API-209', { params: { id: kr } });
    await refused(org.reportA1, 'API-210', 'NOT_FOUND', { params: { id: kr }, body: { value: 1, status: 'on_track' } });
    expect((await detail(org.reportA1, draft)).keyResults).toHaveLength(1);
  });
});

describe('comments and the change log', () => {
  it('let anyone who reads the objective comment, and only the author delete', async () => {
    const mine = await api<WsOkrWritten>(org.managerB, 'API-213', { params: { id: draft }, body: { body: 'Great progress on the billing work.' } });
    await api(org.reportA1, 'API-213', { params: { id: draft }, body: { body: 'Thank you.' } });
    const thread = await api<WsOkrComments>(org.reportB1, 'API-212', { params: { id: draft } });
    expect(thread.items.map((c) => [c.author.displayName, c.canDelete])).toEqual([['Manager B', false], ['Report A1', false]]);
    expect((await api<WsOkrComments>(org.managerB, 'API-212', { params: { id: draft } })).items[0]?.canDelete).toBe(true);
    await refused(org.reportA1, 'API-214', 'FORBIDDEN', { params: { id: mine.id } });
    await api(org.managerB, 'API-214', { params: { id: mine.id } });
    expect((await api<WsOkrComments>(org.reportB1, 'API-212', { params: { id: draft } })).items.map((c) => c.body)).toEqual(['Thank you.']);
    await refused(org.managerB, 'API-214', 'NOT_FOUND', { params: { id: mine.id } }); // already gone
  });

  it('keep a comment on a draft out of a stranger’s reach', async () => {
    const own = await api<WsOkrWritten>(org.reportA2, 'API-201', { body: { level: 'individual', periodKey: PERIOD, title: 'Mentor two engineers' } });
    const note = await api<WsOkrWritten>(org.reportA2, 'API-213', { params: { id: own.id }, body: { body: 'Private thought.' } });
    await refused(org.reportB1, 'API-214', 'NOT_FOUND', { params: { id: note.id } });
    await refused(org.reportB1, 'API-212', 'NOT_FOUND', { params: { id: own.id } });
  });

  it('record each change in words, without what a note says', async () => {
    const log = await api<WsOkrActivity>(org.reportB1, 'API-215', { params: { id: draft } });
    const actions = log.items.map((entry) => entry.action);
    for (const wanted of ['created', 'submitted', 'returned', 'edited', 'key_result_added', 'approved', 'progress_updated', 'closed', 'reopened', 'key_result_removed']) {
      expect(actions, wanted).toContain(wanted);
    }
    expect(actions[0]).toBe('key_result_removed'); // newest first
    expect(log.items.every((entry) => !entry.summary.includes('Make the target measurable') && !entry.summary.includes('Half the volume'))).toBe(true);
    const audited = await rows<{ n: number }>(`SELECT COUNT(*) AS n FROM audit_event WHERE action IN ('objective.write','key_result.write')`);
    expect(Number(audited[0]?.n)).toBeGreaterThan(10);
  });
});

describe('who creates for whom', () => {
  it('makes an objective live at once when a manager or an admin creates it for someone, and refuses a stranger', async () => {
    const body = { level: 'individual', periodKey: PERIOD, title: 'Cut the build time', ownerPersonId: org.reportA2.id, weight: 40 };
    await refused(org.reportB1, 'API-201', 'FORBIDDEN', { body });
    await refused(org.managerB, 'API-201', 'FORBIDDEN', { body });
    await refused(org.reportA1, 'API-201', 'FORBIDDEN', { body });
    const made = await api<WsOkrWritten>(org.managerA, 'API-201', { body });
    expect((await detail(org.reportA2, made.id)).objective).toMatchObject({ state: 'active', approvalState: 'not_required', owner: { id: org.reportA2.id }, weight: 40 });
    const viaAdmin = await api<WsOkrWritten>(org.admin, 'API-201', { body: { ...body, title: 'Document the release steps', weight: 30 } });
    expect((await detail(org.reportB1, viaAdmin.id)).objective.state).toBe('active');
    await refused(org.managerA, 'API-201', 'VALIDATION_FAILED', { body: { ...body, title: 'Over the line', weight: 40 } }); // 40 + 30 + 40 > 100
    // a left person can not be given a goal
    const gone = await addPerson('Former Engineer A', { status: 'exited', managerId: org.managerA.id });
    await refused(org.managerA, 'API-201', 'VALIDATION_FAILED', { body: { ...body, ownerPersonId: gone.id, weight: 0 } });
  });

  it('keeps a withdrawn draft private to its owner', async () => {
    const made = await api<WsOkrWritten>(org.reportB1, 'API-201', { body: { level: 'individual', periodKey: PERIOD, title: 'A plan I dropped' } });
    await api(org.reportB1, 'API-206', { params: { id: made.id }, body: { state: 'cancelled' } });
    await refused(org.reportA1, 'API-202', 'NOT_FOUND', { params: { id: made.id } });
    await refused(org.managerB, 'API-202', 'NOT_FOUND', { params: { id: made.id } });
    expect((await detail(org.reportB1, made.id)).objective.state).toBe('cancelled');
    expect((await list(org.reportB1, 'drafts')).items).toEqual([]);
  });
});

describe('the bootstrap admin on their own', () => {
  it('can have their own goal approved: they draft, submit, find it waiting, and approve it', async () => {
    const own = await api<WsOkrWritten>(org.admin, 'API-201', { body: { level: 'individual', periodKey: PERIOD, title: 'Onboard the first teams', weight: 100 } });
    expect((await detail(org.admin, own.id)).objective.approvalState).toBe('draft');
    await refused(org.managerA, 'API-202', 'NOT_FOUND', { params: { id: own.id } });
    await api(org.admin, 'API-204', { params: { id: own.id } });
    expect((await list(org.admin, 'approvals')).items.map((i) => i.id)).toEqual([own.id]);
    expect((await detail(org.admin, own.id)).can).toMatchObject({ decide: true, submit: false });
    await api(org.admin, 'API-205', { params: { id: own.id }, body: { decision: 'approve' } });
    expect((await detail(org.admin, own.id)).objective).toMatchObject({ state: 'active', approvalState: 'approved' });
  });
});

describe('lists and comparison', () => {
  it('summarise a view, narrow by status without changing the summary, and compare with the quarter before', async () => {
    const all = await list(org.managerA, 'team');
    expect(all.summary).toMatchObject({ total: 3, onTrack: 3, atRisk: 0, offTrack: 0, weightTotal: null }); // Report A1's goal and the two made for Report A2
    const risky = await list(org.managerA, 'team', { status: 'at_risk' });
    expect(risky.items).toEqual([]);
    expect(risky.summary.total).toBe(3);
    expect(all.previous).toEqual({ total: 0, averageProgress: 0 });
    const ahead = await api<WsOkrList>(org.managerA, 'API-200', { query: { view: 'team', periodKey: '2027-Q1' } });
    expect(ahead.items).toEqual([]);
    expect((await api<WsOkrList>(org.managerA, 'API-200', { query: { view: 'all' } })).periodKey).toBe(PERIOD); // the current quarter by default
    const company = await list(org.reportB1, 'all', { level: 'company' });
    expect(company.items).toHaveLength(1);
    // the alignment tree (the `all` view) reads the quarter before as well, so its average progress can say how it changed
    expect((await list(org.managerA, 'all')).previous).toEqual({ total: 0, averageProgress: 0 });
  });
});

describe('viewing as someone', () => {
  it('shows the viewed person’s own view, and their drafts stay out of everyone else’s', async () => {
    const own = await api<WsOkrWritten>(org.reportA2, 'API-201', { body: { level: 'individual', periodKey: PERIOD, title: 'A draft of mine' } });
    const base = await ctxFor(org.reportB1);
    const viewing = { ...base, viewAs: { adminPersonId: org.admin.id, adminPersonRef: 'ref-admin', adminDisplayName: 'HR Admin A', startedAt: NOW, expiresAt: NOW } };
    const seen = await call<WsOkrList>(okrEndpoints, 'API-200', viewing, { query: { view: 'all', periodKey: PERIOD } });
    expect(seen.items.map((i) => i.id)).not.toContain(own.id);
    await expect(call(okrEndpoints, 'API-202', viewing, { params: { id: own.id } })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
