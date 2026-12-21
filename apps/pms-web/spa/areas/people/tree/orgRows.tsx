// The tree's nodes as the kit Tree's rows: a name and a quiet line, a chip only when something is set by hand (or a pod's people report
// elsewhere), and one "Actions for {name}" menu at the row's end. The pod and position are plain words in the line, never chips.
import type { PilotOrgMemberNode, PilotOrgUnitNode, PilotOverrideField } from '@pms/contracts/api';
import { Menu, type MenuAction, type TreeNode } from '@pms/ui';
import type { ReactNode } from 'react';
import { StateChip } from '../../../shared/status/StateChip.tsx';
import { PEOPLE } from '../copy.ts';
import styles from './orgTree.module.css';
import type { OrgNode } from './treeModel.ts';

const W = PEOPLE.tree;

export interface RowActions {
  canManage: boolean;
  viewOnly: boolean;
  /** The signed-in person: nobody deactivates themself from here. */
  selfId: string;
  /** The people of the department by id: a pod's head is on the pod's row, so their actions are in its menu. */
  members: ReadonlyMap<string, PilotOrgMemberNode>;
  personHref: (id: string) => string;
  onAssign: (member: PilotOrgMemberNode) => void;
  onDeactivate: (member: PilotOrgMemberNode) => void;
  onReset: (member: PilotOrgMemberNode, field: PilotOverrideField, applyKeka: boolean) => void;
  onEditPod: (pod: PilotOrgUnitNode) => void;
  onRemovePod: (pod: PilotOrgUnitNode) => void;
}

/** `note` is the chip's words, said in the line on a phone, where the chip would leave the name no room. */
function Words({ name, line, note }: { name: string; line: string; note?: string }): ReactNode {
  return (
    <span className={styles.words}>
      <span className={styles.name} title={name}>
        {name}
      </span>
      <span className={styles.line} title={line}>
        {line}
        {note === undefined ? null : <span className={styles.note}>{` · ${note}`}</span>}
      </span>
    </span>
  );
}

function trailingOf({ chip, name, items }: { chip?: ReactNode; name: string; items: readonly MenuAction[] }): ReactNode {
  if (chip === undefined && items.length === 0) return undefined;
  return (
    <span className={styles.trailing}>
      {chip}
      {items.length === 0 ? null : <Menu kind="more" label={W.actions} accessibleName={W.actionsFor(name)} items={items} align="end" />}
    </span>
  );
}

function memberLine(member: PilotOrgMemberNode, head: boolean): string {
  const role = member.position?.name ?? member.designation;
  const second = member.position !== null && member.designation !== null && member.designation !== member.position.name ? member.designation : null;
  return [head ? W.headRole : null, role, second, member.directReportCount > 0 ? W.reports(member.directReportCount) : null].filter((part): part is string => part !== null && part !== '').join(' · ');
}

function memberItems(member: PilotOrgMemberNode, a: RowActions): MenuAction[] {
  if (!a.canManage) return [];
  const reason = a.viewOnly ? { disabledReason: PEOPLE.viewOnly } : {};
  const self = member.personId === a.selfId ? { disabledReason: PEOPLE.actions.deactivateSelf } : reason;
  return [
    { id: 'assign', label: W.changeLine, onAction: () => a.onAssign(member), ...reason },
    ...member.overrides.map((held): MenuAction => {
      const field = W.fields[held.field];
      const fromKeka = held.kekaValue !== null;
      return { id: `reset-${held.field}`, label: fromKeka ? W.useKeka(field) : W.clearOverride(field), onAction: () => a.onReset(member, held.field, fromKeka), ...reason };
    }),
    { id: 'deactivate', label: W.deactivate, tone: 'danger', onAction: () => a.onDeactivate(member), ...self },
  ];
}

function podItems(pod: PilotOrgUnitNode, a: RowActions): MenuAction[] {
  if (!a.canManage) return [];
  const reason = a.viewOnly ? { disabledReason: PEOPLE.viewOnly } : {};
  const head = pod.head === null ? undefined : a.members.get(pod.head.id);
  const self = head?.personId === a.selfId ? { disabledReason: PEOPLE.actions.deactivateSelf } : reason;
  return [
    { id: 'edit', label: W.editPod, onAction: () => a.onEditPod(pod), ...reason },
    ...(head === undefined ? [] : [{ id: 'head-line', label: W.headLine(head.displayName), onAction: () => a.onAssign(head), ...reason } satisfies MenuAction]),
    ...(head === undefined ? [] : [{ id: 'head-deactivate', label: W.deactivateHead(head.displayName), tone: 'danger', onAction: () => a.onDeactivate(head), ...self } satisfies MenuAction]),
    { id: 'remove', label: W.removePod, tone: 'danger', onAction: () => a.onRemovePod(pod), ...reason },
  ];
}

/** The kit Tree's rows for the nodes. */
export function treeRows(nodes: readonly OrgNode[], a: RowActions): TreeNode[] {
  return nodes.map((node): TreeNode => {
    const children = treeRows(node.children, a);
    switch (node.kind) {
      case 'head':
      case 'person': {
        const { member } = node;
        const held = member.overrides.map((entry) => W.fields[entry.field]);
        const heldWords = held.length === 0 ? undefined : W.byHand(held);
        const chip = heldWords === undefined ? undefined : <span className={styles.chip}><StateChip kind="orgTree" state="by_hand">{heldWords}</StateChip></span>;
        const trailing = trailingOf({ ...(chip === undefined ? {} : { chip }), name: member.displayName, items: memberItems(member, a) });
        return { id: node.key, textValue: member.displayName, label: <Words name={member.displayName} line={memberLine(member, node.kind === 'head')} {...(heldWords === undefined ? {} : { note: heldWords })} />, href: a.personHref(member.personId), ...(trailing === undefined ? {} : { trailing }), children };
      }
      case 'pod': {
        const { pod } = node;
        const apartWords = node.apart === 0 ? undefined : W.headMismatch(node.apart);
        const chip = apartWords === undefined ? undefined : <span className={styles.chip}><StateChip kind="orgTree" state="head_mismatch">{apartWords}</StateChip></span>;
        const trailing = trailingOf({ ...(chip === undefined ? {} : { chip }), name: pod.name, items: podItems(pod, a) });
        return { id: node.key, textValue: pod.name, label: <Words name={pod.name} line={W.podLine(pod.head?.displayName ?? null, node.people)} {...(apartWords === undefined ? {} : { note: apartWords })} />, ...(trailing === undefined ? {} : { trailing }), children };
      }
      case 'vacant':
        return { id: node.key, textValue: W.vacantName, label: <Words name={W.vacantName} line={W.vacantLine} />, children };
      case 'unassigned':
        return { id: node.key, textValue: W.unassignedName, label: <Words name={W.unassignedName} line={W.unassignedLine(node.children.length)} />, children };
    }
  });
}
