// The menu on each row of the tree: what an admin can do to a person or a pod from its row, as the kit Menu's items.
import type { PilotOrgMemberNode, PilotOrgUnitNode, PilotOverrideField } from '@pms/contracts/api';
import type { MenuAction } from '@pms/ui';
import { PEOPLE } from '../copy.ts';
import { heldByHand } from './treeModel.ts';

const W = PEOPLE.tree;

export interface RowActions {
  canManage: boolean;
  viewOnly: boolean;
  /** The signed-in person: nobody deactivates themself from here. */
  selfId: string;
  /** The people of the department by id: a pod's head is on the pod's row, so their actions are in its menu. */
  members: ReadonlyMap<string, PilotOrgMemberNode>;
  /** Names by id: the department's people, its head and its pods' heads (who a person reports to, when it is not their pod's head). */
  names: ReadonlyMap<string, string>;
  personHref: (id: string) => string;
  onAssign: (member: PilotOrgMemberNode) => void;
  onDeactivate: (member: PilotOrgMemberNode) => void;
  onReset: (member: PilotOrgMemberNode, field: PilotOverrideField, applyKeka: boolean) => void;
  onEditPod: (pod: PilotOrgUnitNode) => void;
  onRemovePod: (pod: PilotOrgUnitNode) => void;
}

/** The items that hand one held field back to Keka. `whose` names the person when the menu is a pod's, where it is not obvious. */
function resetItems(member: PilotOrgMemberNode, a: RowActions, reason: Partial<MenuAction>, whose: boolean): MenuAction[] {
  return heldByHand(member).map((held): MenuAction => {
    const field = W.fields[held.field];
    const fromKeka = held.kekaValue !== null;
    const label = whose ? (fromKeka ? W.headUseKeka(member.displayName, field) : W.headClearOverride(member.displayName, field)) : fromKeka ? W.useKeka(field) : W.clearOverride(field);
    return { id: `reset-${held.field}`, label, onAction: () => a.onReset(member, held.field, fromKeka), ...reason };
  });
}

export function memberItems(member: PilotOrgMemberNode, a: RowActions): MenuAction[] {
  if (!a.canManage) return [];
  const reason = a.viewOnly ? { disabledReason: PEOPLE.viewOnly } : {};
  const self = member.personId === a.selfId ? { disabledReason: PEOPLE.actions.deactivateSelf } : reason;
  return [
    { id: 'assign', label: W.changeLine, onAction: () => a.onAssign(member), ...reason },
    ...resetItems(member, a, reason, false),
    { id: 'deactivate', label: W.deactivate, tone: 'danger', onAction: () => a.onDeactivate(member), ...self },
  ];
}

export function podItems(pod: PilotOrgUnitNode, a: RowActions): MenuAction[] {
  if (!a.canManage) return [];
  const reason = a.viewOnly ? { disabledReason: PEOPLE.viewOnly } : {};
  const head = pod.head === null ? undefined : a.members.get(pod.head.id);
  const self = head?.personId === a.selfId ? { disabledReason: PEOPLE.actions.deactivateSelf } : reason;
  return [
    { id: 'edit', label: W.editPod, onAction: () => a.onEditPod(pod), ...reason },
    ...(head === undefined ? [] : [{ id: 'head-line', label: W.headLine(head.displayName), onAction: () => a.onAssign(head), ...reason } satisfies MenuAction]),
    ...(head === undefined ? [] : resetItems(head, a, reason, true)),
    ...(head === undefined ? [] : [{ id: 'head-deactivate', label: W.deactivateHead(head.displayName), tone: 'danger', onAction: () => a.onDeactivate(head), ...self } satisfies MenuAction]),
    { id: 'remove', label: W.removePod, tone: 'danger', onAction: () => a.onRemovePod(pod), ...reason },
  ];
}
