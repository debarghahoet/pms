// @vitest-environment node
// The org tree's shape, from the server's data: the head at the root, then pods with their heads, then people; nobody lost.
import type { PilotOrgMemberNode, PilotOrgTreeResponse, PilotOrgUnitNode } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { fakeId } from '../../../testing/fakeWorker.ts';
import { buildOrgTree, heldByHand, movesOnLeaving, movesOnRemoving, type OrgNode, parentKeys, planMove, podParents, POD_LINE_REASON } from './treeModel.ts';

const DEPT = { id: fakeId(10), kind: 'department', name: 'Technology', parentId: null, head: null, memberCount: 5 } as const satisfies PilotOrgUnitNode;
const pod = (n: number, name: string, head: number | null, parentId: string = DEPT.id): PilotOrgUnitNode => ({
  id: fakeId(100 + n),
  kind: 'pod',
  name,
  parentId,
  head: head === null ? null : { id: fakeId(head), displayName: `Person ${head}` },
  memberCount: 0,
});
const member = (n: number, more: Partial<PilotOrgMemberNode> = {}): PilotOrgMemberNode => ({
  personId: fakeId(n),
  displayName: `Person ${n}`,
  designation: null,
  managerId: null,
  podId: null,
  isDepartmentHead: false,
  position: null,
  overrides: [],
  directReportCount: 0,
  hasKekaLink: false,
  podHeadMismatch: false,
  ...more,
});
const tree = (members: PilotOrgMemberNode[], pods: PilotOrgUnitNode[] = []): PilotOrgTreeResponse => ({
  companyRoot: null,
  department: DEPT,
  pods,
  positions: [],
  members,
  unassignedIds: [],
  canManage: true,
});
const shape = (nodes: readonly OrgNode[]): unknown[] =>
  nodes.map((node) => [node.kind === 'pod' ? node.pod.name : node.kind === 'head' || node.kind === 'person' ? node.member.displayName : node.kind === 'outsideHead' ? node.person.displayName : node.kind, ...(node.children.length === 0 ? [] : [shape(node.children)])]);

describe('the org tree', () => {
  it('puts the head at the root, then the pods with their heads, then the people', () => {
    const p1 = pod(1, 'Platform', 2);
    const nodes = buildOrgTree(
      tree(
        [member(1, { isDepartmentHead: true }), member(2, { managerId: fakeId(1), podId: p1.id }), member(3, { managerId: fakeId(2), podId: p1.id }), member(4, { managerId: fakeId(1) })],
        [p1],
      ),
    );
    expect(shape(nodes)).toEqual([['Person 1', [['Platform', [['Person 3']]], ['Person 4']]]]);
    expect(parentKeys(nodes)).toEqual(['person:' + fakeId(1), 'pod:' + p1.id]);
  });

  it('nests a pod under its parent pod, and counts the people who report elsewhere', () => {
    const outer = pod(1, 'Outer', 2);
    const inner = pod(2, 'Inner', 3, outer.id);
    const nodes = buildOrgTree(tree([member(1, { isDepartmentHead: true }), member(2, { podId: outer.id }), member(3, { podId: inner.id }), member(4, { podId: outer.id, managerId: fakeId(1), podHeadMismatch: true })], [outer, inner]));
    expect(shape(nodes)).toEqual([['Person 1', [['Outer', [['Inner'], ['Person 4']]]]]]);
    const root = nodes[0] as OrgNode;
    const outerNode = root.children[0] as Extract<OrgNode, { kind: 'pod' }>;
    expect(outerNode.apart).toBe(1); // Person 4 reports to the department head, not to the pod's head
  });

  it('keeps a department with no head, and lists everyone with no manager here as unassigned', () => {
    const nodes = buildOrgTree(tree([member(1), member(2, { managerId: fakeId(1) }), member(3, { managerId: fakeId(99) })]));
    expect(shape(nodes)).toEqual([['vacant'], ['unassigned', [['Person 1', [['Person 2']]], ['Person 3']]]]);
  });

  it('lists the people with no manager at the top of the unassigned group, each with their reports, even when a report sorts first', () => {
    // Person 8 has no manager; Persons 1 to 3 report to them and sort before them
    const nodes = buildOrgTree(tree([member(8), member(1, { managerId: fakeId(8) }), member(2, { managerId: fakeId(8) }), member(3, { managerId: fakeId(1) })]));
    expect(shape(nodes)).toEqual([['vacant'], ['unassigned', [['Person 8', [['Person 1', [['Person 3']]], ['Person 2']]]]]]);
    const group = nodes[1] as Extract<OrgNode, { kind: 'unassigned' }>;
    expect(group.count).toBe(1); // one person has no manager; their reports have one
  });

  it('draws the head the department names as the root, even from another department, and nests their reports', () => {
    const outside = { id: fakeId(77), displayName: 'Person 77' };
    const t = { ...tree([member(1, { managerId: fakeId(77) }), member(2, { managerId: fakeId(1) })]), department: { ...DEPT, head: outside } };
    const nodes = buildOrgTree(t);
    expect(shape(nodes)).toEqual([['Person 77', [['Person 1', [['Person 2']]]]]]);
    expect(nodes[0]?.kind).toBe('outsideHead');
  });

  it('marks a pod head who has no manager', () => {
    const p1 = pod(1, 'Platform', 2);
    const nodes = buildOrgTree(tree([member(1, { isDepartmentHead: true }), member(2, { podId: p1.id })], [p1]));
    const podNode = nodes[0]?.children[0] as Extract<OrgNode, { kind: 'pod' }>;
    expect(podNode.headNoManager).toBe(true);
  });

  it('shows a pod whose parent is not in the tree, under the root', () => {
    const lost = pod(1, 'Lost', null, fakeId(555));
    expect(shape(buildOrgTree(tree([member(1, { isDepartmentHead: true })], [lost])))).toEqual([['Person 1', [['Lost']]]]);
  });

  it('says who a person\'s reports move to when they leave: their manager, or nobody for a head', () => {
    const t = tree([member(1, { isDepartmentHead: true }), member(2, { managerId: fakeId(1) }), member(3, { managerId: fakeId(2) }), member(4, { managerId: fakeId(2) })]);
    const manager = t.members[1] as PilotOrgMemberNode;
    expect(movesOnLeaving(t, manager)).toEqual({ moves: [{ personId: fakeId(3), name: 'Person 3' }, { personId: fakeId(4), name: 'Person 4' }], toName: 'Person 1' });
    expect(movesOnLeaving(t, t.members[0] as PilotOrgMemberNode).toName).toBeNull();
  });

  it('says who moves up when a pod is removed, and where, by the server\'s rule', () => {
    const outer = pod(1, 'Outer', null);
    const inner = pod(2, 'Inner', null, outer.id);
    const t = tree([member(1, { podId: outer.id })], [outer, inner]);
    // a pod with no head moves nobody's line; its child pods move up to its parent
    expect(movesOnRemoving(t, outer)).toEqual({ moves: [], pods: 1, toName: DEPT.name });
    expect(movesOnRemoving(t, inner)).toEqual({ moves: [], pods: 0, toName: 'Outer' });
    // with a head: those who report to the head move to the head's own manager (the department here has no head), a line set by hand stays
    const led = pod(3, 'Led', 2);
    const people = [
      member(1, { isDepartmentHead: true }),
      member(2, { managerId: fakeId(1), podId: led.id }),
      member(4, { managerId: fakeId(2), podId: led.id }),
      member(5, { managerId: fakeId(2), podId: led.id, overrides: [{ field: 'manager', setByName: 'HR Admin A', setAt: '2026-12-01T05:30:00.000Z', reason: null, kekaValue: null }] }),
      member(6, { managerId: fakeId(1), podId: led.id }),
    ];
    expect(movesOnRemoving(tree(people, [led]), led)).toEqual({ moves: [{ name: 'Person 4', to: 'Person 1' }], pods: 0, toName: DEPT.name });
  });

  it('moves nobody when the unit above has the pod\'s own head, and walks the head\'s manager chain otherwise', () => {
    const led = pod(3, 'Led', 2);
    const people = [member(1), member(2, { managerId: fakeId(1), podId: led.id }), member(4, { managerId: fakeId(2), podId: led.id })];
    const sameHead = { ...tree(people, [led]), department: { ...DEPT, head: { id: fakeId(2), displayName: 'Person 2' } } };
    expect(movesOnRemoving(sameHead, led).moves).toEqual([]);
    // the unit above's head is the pod head's manager's manager: the first candidate that is not the pod head
    const other = { ...tree(people, [led]), department: { ...DEPT, head: { id: fakeId(9), displayName: 'Person 9' } } };
    expect(movesOnRemoving(other, led).moves).toEqual([{ name: 'Person 4', to: 'Person 9' }]);
    // nobody above at all: unassigned
    const alone = tree([member(2, { podId: led.id }), member(4, { managerId: fakeId(2), podId: led.id })], [led]);
    expect(movesOnRemoving(alone, led).moves).toEqual([{ name: 'Person 4', to: null }]);
  });

  it('counts a manager row the pod wrote as no override, and a pinned one as set by hand', () => {
    const entry = (reason: string | null) => ({ field: 'manager' as const, setByName: 'HR Admin A', setAt: '2026-12-01T05:30:00.000Z', reason, kekaValue: null });
    expect(heldByHand(member(1, { overrides: [entry(POD_LINE_REASON)] }))).toEqual([]);
    expect(heldByHand(member(1, { overrides: [entry(null), entry('Stays with C')] }))).toHaveLength(2);
  });

  it('offers a pod no parent that would make a loop', () => {
    const a = pod(1, 'A', null);
    const b = pod(2, 'B', null, a.id);
    const c = pod(3, 'C', null, b.id);
    const t = tree([], [a, b, c]);
    expect(podParents(t, a.id).map((p) => p.name)).toEqual([]);
    expect(podParents(t, b.id).map((p) => p.name)).toEqual(['A']);
    expect(podParents(t, null).map((p) => p.name)).toEqual(['A', 'B', 'C']);
  });
});

describe('planMove (drag to move)', () => {
  const key = (n: number): string => `person:${fakeId(n)}`;
  // 1 heads the department; 2 reports to 1; 3 to 2; 4 to 3; 5 to 1; 6 and 7 report to each other; 8 to someone outside the department
  const MEMBERS = [
    member(1, { isDepartmentHead: true }),
    member(2, { managerId: fakeId(1) }),
    member(3, { managerId: fakeId(2) }),
    member(4, { managerId: fakeId(3) }),
    member(5, { managerId: fakeId(1) }),
    member(6, { managerId: fakeId(7) }),
    member(7, { managerId: fakeId(6) }),
    member(8, { managerId: fakeId(90) }),
  ];
  const AWAY_HEAD: PilotOrgTreeResponse = { ...tree(MEMBERS), department: { ...DEPT, head: { id: fakeId(50), displayName: 'Person 50' } } };

  it.each([
    ['a peer', key(3), key(5), 1],
    ['the department head, from further down', key(4), key(1), 0],
    ['a manager with their whole line under them', key(2), key(5), 2],
    ['someone whose manager is outside the department', key(8), key(5), 0],
    ['under someone whose manager is outside the department', key(5), key(8), 0],
    ['the department head under someone who is not below them', key(1), key(8), 4],
    ['out of an existing loop', key(6), key(5), 1],
    ['under someone in a loop that does not include them', key(5), key(6), 0],
    ['under a department head from another department', key(3), key(50), 1],
  ])('allows %s', (_case, dragged, target, carried) => {
    const plan = planMove(AWAY_HEAD, dragged, target);
    expect(plan).toMatchObject({ ok: true, person: { personId: dragged.slice(7) }, target: { personId: target.slice(7) }, carried });
  });

  it.each([
    ['themself', key(3), key(3), 'self'],
    ['a direct report', key(2), key(3), 'below'],
    ['someone further below', key(2), key(4), 'below'],
    ['anyone, for the head whose line holds them', key(1), key(4), 'below'],
    ['the manager they already have', key(3), key(2), 'already'],
    ['a pod', key(3), 'pod:' + fakeId(101), 'not_a_person'],
    ['the unassigned group', key(3), 'unassigned', 'not_a_person'],
    ['the vacant root', key(3), 'root', 'not_a_person'],
    ['nobody known', key(3), key(99), 'not_a_person'],
    ['for a dragged pod', 'pod:' + fakeId(101), key(3), 'not_a_person'],
    ['for a dragged head from another department', key(50), key(3), 'not_a_person'],
  ])('refuses %s', (_case, dragged, target, reason) => {
    expect(planMove(AWAY_HEAD, dragged, target)).toEqual({ ok: false, reason });
  });

  it('refuses everything for someone who cannot manage the tree', () => {
    expect(planMove({ ...AWAY_HEAD, canManage: false }, key(3), key(5))).toEqual({ ok: false, reason: 'not_allowed' });
  });
});
