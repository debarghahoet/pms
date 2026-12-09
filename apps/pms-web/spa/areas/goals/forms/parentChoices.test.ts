// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { WsOkrObjectiveSummary } from '@pms/contracts/api';
import { GOALS } from '../copy.ts';
import { descendantsOf, groupOf, parentChoices } from './parentChoices.ts';
import { defaultUnit } from './createModel.ts';
import type { WsOkrContext } from '@pms/contracts/api';

const unit = (n: number, name: string) => ({ id: `u${n}`, name });
const A = unit(1, 'Tech');
const B = unit(2, 'Product');
const person = (id: string) => ({ id, displayName: `Person ${id}` });
let count = 0;
const goal = (more: Partial<WsOkrObjectiveSummary> & { title: string }): WsOkrObjectiveSummary =>
  ({
    id: `g${(count += 1)}`,
    level: 'individual',
    orgUnit: null,
    team: A,
    owner: person('me'),
    parentId: null,
    periodKey: '2026-Q4',
    periodFrom: '2026-10-01',
    periodTo: '2026-12-31',
    state: 'active',
    status: 'on_track',
    weight: 0,
    approvalState: 'approved',
    decisionNote: null,
    progress: 0,
    keyResultCount: 0,
    childCount: 0,
    updatedAt: '2026-12-01T05:30:00.000Z',
    ...more,
  }) satisfies WsOkrObjectiveSummary;

const me = { departmentId: A.id, managerIds: ['boss', 'bigboss'] };

describe('the goals a goal may be aligned to', () => {
  const company = goal({ title: 'Grow the business', level: 'company', team: null, owner: person('admin') });
  const dept = goal({ title: 'Faster delivery', level: 'department', team: A, orgUnit: A, owner: person('boss-of-nobody') });
  const bossGoal = goal({ title: 'Raise quality', owner: person('boss'), parentId: dept.id });
  const bigBossGoal = goal({ title: 'Plan the year', owner: person('bigboss') });
  const otherTeam = goal({ title: 'Support the launch', team: B, owner: person('p9') });
  const otherDept = goal({ title: 'Better support', level: 'department', team: B, orgUnit: B, owner: person('p8') });
  const self = goal({ title: 'My goal', parentId: bossGoal.id });
  const child = goal({ title: 'Under mine', parentId: self.id });
  const grandchild = goal({ title: 'Under that', parentId: child.id, owner: person('p7'), team: B });
  const closed = goal({ title: 'Finished', state: 'closed', owner: person('boss') });
  const draft = goal({ title: 'Not yet', state: 'draft', owner: person('boss') });
  const items = [grandchild, closed, otherDept, child, draft, self, otherTeam, company, bossGoal, dept, bigBossGoal];

  it('finds the aligned goals of a goal, at any depth', () => {
    expect([...descendantsOf(items, self.id)].sort()).toEqual([child.id, grandchild.id].sort());
    expect(descendantsOf(items, grandchild.id).size).toBe(0);
    // a loop already in the data ends
    const a = goal({ title: 'a' });
    const b = goal({ title: 'b', parentId: a.id });
    expect(descendantsOf([{ ...a, parentId: b.id }, b], a.id).size).toBe(2);
  });

  it('leaves out the goal itself, its aligned goals, and every goal that is not active', () => {
    const titles = parentChoices(items, { selfId: self.id, me }).map((c) => c.label);
    expect(titles.join('|')).not.toMatch(/My goal|Under mine|Under that|Finished|Not yet/);
    expect(titles).toHaveLength(6);
  });

  it('lists the goals of the people above the caller first, then their department, the company, and other teams', () => {
    const got = parentChoices(items, { selfId: self.id, me });
    expect(got.map((c) => c.group)).toEqual(['manager', 'manager', 'department', 'company', 'other', 'other']);
    expect(got.map((c) => c.label)).toEqual([
      GOALS.form.parentChoice('Plan the year', 'Person bigboss'),
      GOALS.form.parentChoice('Raise quality', 'Person boss'),
      GOALS.form.parentChoice('Faster delivery', 'Person boss-of-nobody'),
      GOALS.form.parentChoice('Grow the business', 'Person admin'),
      GOALS.form.parentChoice('Better support', 'Person p8'),
      GOALS.form.parentChoice('Support the launch', 'Person p9'),
    ]);
  });

  it('says on each choice its group, level and team, and offers every goal when nothing is excluded', () => {
    const got = parentChoices(items, { selfId: undefined, me });
    expect(got).toHaveLength(9); // the draft and the closed one are not offered
    const raise = got.find((c) => c.label.startsWith('Raise quality'));
    expect(raise?.description).toBe(GOALS.form.parentLine(GOALS.form.parentGroups.manager, GOALS.levels.individual, 'Tech'));
    expect(got.find((c) => c.label.startsWith('Grow the business'))?.description).toBe(GOALS.form.parentLine(GOALS.form.parentGroups.company, GOALS.levels.company, null));
  });

  it('puts a manager’s goal in the manager group whatever its level, and keeps a chosen goal that is no longer active', () => {
    expect(groupOf(goal({ title: 'x', level: 'department', owner: person('boss') }), me)).toBe('manager');
    expect(groupOf(goal({ title: 'x', team: null }), { departmentId: null, managerIds: [] })).toBe('other');
    const got = parentChoices(items, { selfId: self.id, me, keep: { id: closed.id, title: 'Finished', level: 'individual' } });
    expect(got[0]).toMatchObject({ id: closed.id, group: null });
  });
});

describe('the department a new department goal starts on', () => {
  const context = (departmentId: string | null, units: { id: string; name: string }[]) => ({ departments: units, me: { departmentId, managerIds: [] } }) as unknown as WsOkrContext;
  it('is the caller’s own when they may set its goals, else the first they may, and empty before the context is read', () => {
    expect(defaultUnit(context('u2', [A, B]))).toBe('u2'); // an admin sees every department and starts on their own
    expect(defaultUnit(context('u1', [B]))).toBe('u2');
    expect(defaultUnit(context(null, [A, B]))).toBe('u1');
    expect(defaultUnit(context('u1', []))).toBe('');
    expect(defaultUnit(null)).toBe('');
  });
});
