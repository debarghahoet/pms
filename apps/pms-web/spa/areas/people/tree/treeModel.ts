// The org tree as rows: what the server sends (a department, its pods, its people with their managers) becomes one tree of
// nodes, department head first, then pods (each with its head), then people. Pure: no React, so it is tested on its own.
import type { PilotOrgMemberNode, PilotOrgTreeResponse, PilotOrgUnitNode } from '@pms/contracts/api';

export type OrgNode =
  /** The department head, at the root. */
  | { kind: 'head'; key: string; member: PilotOrgMemberNode; children: OrgNode[] }
  /** The department's head, who belongs to another department: the tree has only their name, so the row has no actions. */
  | { kind: 'outsideHead'; key: string; person: { id: string; displayName: string }; children: OrgNode[] }
  /** The root of a department with no head. */
  | { kind: 'vacant'; key: string; children: OrgNode[] }
  /** A pod: its head is on the row, its people are the children. `apart` counts the people who do not report to the head; `headNoManager` is a head who reports to nobody. */
  | { kind: 'pod'; key: string; pod: PilotOrgUnitNode; apart: number; people: number; headNoManager: boolean; children: OrgNode[] }
  | { kind: 'person'; key: string; member: PilotOrgMemberNode; children: OrgNode[] }
  /** People with no manager in this department: `count` is those at the top of the group (each with their own reports beneath). */
  | { kind: 'unassigned'; key: string; count: number; children: OrgNode[] };

export const nodeKey = { person: (id: string): string => `person:${id}`, pod: (id: string): string => `pod:${id}`, root: 'root', unassigned: 'unassigned' } as const;

const byName = (a: { displayName: string }, b: { displayName: string }): number => a.displayName.localeCompare(b.displayName);

/** The tree's roots: the department (with its head, or vacant) and, when anyone is left over, the unassigned. */
export function buildOrgTree(tree: PilotOrgTreeResponse): OrgNode[] {
  const placed = new Set<string>();
  const podsPlaced = new Set<string>();
  // the head is whoever the department names (any active person can be, in this department or another), else the flagged member
  const named = tree.department.head;
  const head = tree.members.find((member) => member.isDepartmentHead) ?? (named === null ? undefined : tree.members.find((member) => member.personId === named.id));
  const outside = head === undefined && named !== null ? named : null;
  if (head !== undefined) placed.add(head.personId);
  if (outside !== null) placed.add(outside.id);
  const memberIds = new Set(tree.members.map((member) => member.personId));

  const podHeadOf = new Map<string, string>();
  for (const pod of tree.pods) if (pod.head !== null) podHeadOf.set(pod.id, pod.head.id);
  const podOfHead = new Map<string, PilotOrgUnitNode>();
  for (const pod of tree.pods) if (pod.head !== null && !podOfHead.has(pod.head.id)) podOfHead.set(pod.head.id, pod);

  /** The people with no pod who report to this person. */
  const reportsOf = (managerId: string): OrgNode[] =>
    tree.members
      .filter((member) => member.managerId === managerId && member.podId === null && !placed.has(member.personId) && !podOfHead.has(member.personId))
      .sort(byName)
      .map((member) => personNode(member));

  function personNode(member: PilotOrgMemberNode): OrgNode {
    placed.add(member.personId);
    return { kind: 'person', key: nodeKey.person(member.personId), member, children: reportsOf(member.personId) };
  }

  function podNode(pod: PilotOrgUnitNode): OrgNode {
    podsPlaced.add(pod.id);
    const headId = pod.head?.id;
    const members = tree.members.filter((member) => member.podId === pod.id && member.personId !== headId && !placed.has(member.personId)).sort(byName);
    const childPods = tree.pods.filter((other) => other.parentId === pod.id && !podsPlaced.has(other.id)).map(podNode);
    if (headId !== undefined) placed.add(headId);
    const people = members.map((member) => personNode(member));
    // someone with no pod who reports to the pod's head sits in the pod too
    const alsoReport = headId === undefined ? [] : reportsOf(headId);
    const all = [...childPods, ...people, ...alsoReport];
    const apart = members.filter((member) => member.podHeadMismatch).length; // the server's flag (a pod head, and a person who reports elsewhere)
    const headMember = headId === undefined ? undefined : tree.members.find((member) => member.personId === headId);
    const headNoManager = headMember !== undefined && headMember.managerId === null && !headMember.isDepartmentHead;
    return { kind: 'pod', key: nodeKey.pod(pod.id), pod, apart, people: members.length + alsoReport.length, headNoManager, children: all };
  }

  const topPods = tree.pods.filter((pod) => pod.parentId === tree.department.id || pod.parentId === null).map(podNode);
  const headId = head?.personId ?? outside?.id;
  const underHead = headId === undefined ? [] : reportsOf(headId);
  // a pod whose parent is not in this tree still shows, under the root
  const strayPods = tree.pods.filter((pod) => !podsPlaced.has(pod.id)).map(podNode);
  const rootChildren = [...topPods, ...strayPods, ...underHead];
  const root: OrgNode =
    head !== undefined
      ? { kind: 'head', key: nodeKey.person(head.personId), member: head, children: rootChildren }
      : outside !== null
        ? { kind: 'outsideHead', key: nodeKey.person(outside.id), person: outside, children: rootChildren }
        : { kind: 'vacant', key: nodeKey.root, children: rootChildren };

  // the people with no manager here start the group (a manager who is nobody in this department is no manager here), each with their own
  // reports beneath, so a report is never listed above the person they report to; whoever is still left (a loop) follows
  const left = tree.members.filter((member) => !placed.has(member.personId)).sort(byName);
  const leftNodes: OrgNode[] = [];
  for (const member of left) if (!placed.has(member.personId) && (member.managerId === null || !memberIds.has(member.managerId))) leftNodes.push(personNode(member));
  for (const member of left) if (!placed.has(member.personId)) leftNodes.push(personNode(member));
  return leftNodes.length === 0 ? [root] : [root, { kind: 'unassigned', key: nodeKey.unassigned, count: leftNodes.length, children: leftNodes }];
}

/** Every key that has children: the rows that can open. */
export function parentKeys(nodes: readonly OrgNode[]): string[] {
  return nodes.flatMap((node) => (node.children.length === 0 ? [] : [node.key, ...parentKeys(node.children)]));
}

/** Who a person's reports would move to when the person leaves the tree: their manager, or nobody (unassigned). */
export function movesOnLeaving(tree: PilotOrgTreeResponse, member: PilotOrgMemberNode): { moves: { personId: string; name: string }[]; toName: string | null } {
  const moves = tree.members.filter((other) => other.managerId === member.personId).sort(byName).map((other) => ({ personId: other.personId, name: other.displayName }));
  const parent = member.isDepartmentHead || member.managerId === null ? undefined : tree.members.find((other) => other.personId === member.managerId);
  return { moves, toName: parent?.displayName ?? null };
}

/** The reason the server gives a manager row it writes when a pod places someone (modules/workspace/people/overrides.ts, POD_LINE_REASON). It is not a pin. */
export const POD_LINE_REASON = 'Placed by the org tree';

/** The fields a person's line holds by hand: every override except the pod's own placement of their manager, which Keka may still change. */
export function heldByHand(member: Pick<PilotOrgMemberNode, 'overrides'>): PilotOrgMemberNode['overrides'] {
  return member.overrides.filter((entry) => !(entry.field === 'manager' && entry.reason === POD_LINE_REASON));
}

/**
 * What removing a pod moves, by the server's own rule (API-402, pods.ts): nobody moves when the unit above has the pod's own head as head;
 * otherwise the pod's people who report to its head (a manager pinned by hand excepted) go to the first active person of the unit above's
 * head and then the pod head's manager chain, other than the head, or become unassigned when there is none. A pod with no head moves nobody's
 * line. While the server's plan loads this sizes the list, so the plan lands in the same boxes; the chain stops where this tree does.
 */
export function movesOnRemoving(tree: PilotOrgTreeResponse, pod: PilotOrgUnitNode): { moves: { name: string; to: string | null }[]; pods: number; toName: string } {
  const parent = tree.pods.find((other) => other.id === pod.parentId);
  const toName = parent?.name ?? tree.department.name;
  const pods = tree.pods.filter((other) => other.parentId === pod.id).length;
  const headId = pod.head?.id ?? null;
  if (headId === null) return { moves: [], pods, toName };
  const above = (parent ?? tree.department).head;
  if (above?.id === headId) return { moves: [], pods, toName };
  const byId = new Map(tree.members.map((other) => [other.personId, other]));
  const nameOf = (id: string): string | null => (above?.id === id ? above.displayName : (byId.get(id)?.displayName ?? null));
  const chain: string[] = [];
  for (let at = byId.get(headId)?.managerId ?? null; at !== null && !chain.includes(at); at = byId.get(at)?.managerId ?? null) chain.push(at);
  const newId = [...(above === null || above === undefined ? [] : [above.id]), ...chain].find((candidate) => candidate !== headId) ?? null;
  const to = newId === null ? null : nameOf(newId);
  const moves = tree.members
    .filter((other) => other.podId === pod.id && other.managerId === headId && other.personId !== newId && !heldByHand(other).some((o) => o.field === 'manager'))
    .sort(byName)
    .map((other) => ({ name: other.displayName, to }));
  return { moves, pods, toName };
}

/** The pods a pod may sit under: not itself, and not anything below it (that would be a loop). */
export function podParents(tree: PilotOrgTreeResponse, podId: string | null): PilotOrgUnitNode[] {
  if (podId === null) return [...tree.pods];
  const below = new Set<string>([podId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const pod of tree.pods) {
      if (pod.parentId !== null && below.has(pod.parentId) && !below.has(pod.id)) {
        below.add(pod.id);
        grew = true;
      }
    }
  }
  return tree.pods.filter((pod) => !below.has(pod.id));
}

/** Names by id: the department's people, its head and its pods' heads (a head may work in another department, so is not a member). */
export function namesOf(tree: PilotOrgTreeResponse | undefined): Map<string, string> {
  const byId = new Map<string, string>((tree?.members ?? []).map((m) => [m.personId, m.displayName]));
  for (const head of [tree?.department.head, ...(tree?.pods.map((p) => p.head) ?? [])]) if (head !== null && head !== undefined) byId.set(head.id, head.displayName);
  return byId;
}

/** Why a dragged row may not be dropped on another. */
export type MoveRefusal = 'not_allowed' | 'not_a_person' | 'self' | 'below' | 'already';

export type MovePlan =
  | { ok: true; person: PilotOrgMemberNode; target: { personId: string; displayName: string }; carried: number }
  | { ok: false; reason: MoveRefusal };

const personOfKey = (key: string): string | null => (key.startsWith('person:') ? key.slice('person:'.length) : null);

/**
 * What dropping one row on another would do, by the two rows' node keys: the first person then reports to the second. Decided by who
 * reports to whom (`managerId`), never by where the rows sit, since pods and the unassigned group nest differently. A chain that leaves
 * the department is not seen here: the server refuses that loop. `carried` counts those below the person in this department.
 */
export function planMove(tree: PilotOrgTreeResponse, draggedKey: string, targetKey: string): MovePlan {
  if (!tree.canManage) return { ok: false, reason: 'not_allowed' };
  const byId = new Map(tree.members.map((member) => [member.personId, member]));
  const draggedId = personOfKey(draggedKey);
  const targetId = personOfKey(targetKey);
  const person = draggedId === null ? undefined : byId.get(draggedId);
  // a department head from another department has a person's row and may take people on, though their own row cannot move
  const head = tree.department.head;
  const member = targetId === null ? undefined : byId.get(targetId);
  const target = member ?? (head !== null && head.id === targetId ? { personId: head.id, displayName: head.displayName } : undefined);
  if (person === undefined || target === undefined) return { ok: false, reason: 'not_a_person' };
  if (target.personId === person.personId) return { ok: false, reason: 'self' };
  const seen = new Set<string>();
  for (let at = member?.managerId ?? null; at !== null && !seen.has(at); at = byId.get(at)?.managerId ?? null) {
    if (at === person.personId) return { ok: false, reason: 'below' };
    seen.add(at);
  }
  if (person.managerId === target.personId) return { ok: false, reason: 'already' };
  const below = new Set<string>([person.personId]);
  const queue = [person.personId];
  for (const id of queue) {
    for (const other of tree.members) {
      if (other.managerId === id && !below.has(other.personId)) {
        below.add(other.personId);
        queue.push(other.personId);
      }
    }
  }
  return { ok: true, person, target: { personId: target.personId, displayName: target.displayName }, carried: below.size - 1 };
}
