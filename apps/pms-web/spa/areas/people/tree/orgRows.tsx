// The tree's nodes as the kit Tree's rows: a name and a quiet line, a chip only for a signal (something set by hand, a person who reports
// to someone other than their pod's head, a pod head with no manager), and one "Actions for {name}" menu at the row's end. The pod and
// position are plain words in the line, never chips. Below 600 px the chips go and the signals are said first in the line, so a long role
// can only cut the end of it; the row's title always has all of it.
import type { PilotOrgMemberNode } from '@pms/contracts/api';
import { Menu, type MenuAction, type TreeNode } from '@pms/ui';
import type { ReactNode } from 'react';
import { StateChip } from '../../../shared/status/StateChip.tsx';
import { PEOPLE } from '../copy.ts';
import styles from './orgTree.module.css';
import { heldByHand } from './treeModel.ts';
import { memberItems, podItems, type RowActions } from './rowItems.ts';
import type { OrgNode } from './treeModel.ts';

const W = PEOPLE.tree;

export type { RowActions } from './rowItems.ts';

/** What a row says besides its words: the state (its colour family) and the words, as a chip from 600 px and in the line below it. */
interface Signal {
  state: 'by_hand' | 'head_mismatch' | 'no_manager';
  words: string;
}

/** `signals` are the chips' words, said first in the line on a phone, where the chips would leave the name no room. */
function Words({ name, line, signals }: { name: string; line: string; signals: readonly Signal[] }): ReactNode {
  const note = signals.map((signal) => signal.words).join(' · ');
  return (
    <span className={styles.words}>
      <span className={styles.name} title={name}>
        {name}
      </span>
      <span className={styles.line} title={[note, line].filter((part) => part !== '').join(' · ')}>
        {note === '' ? null : <span className={styles.note}>{line === '' ? note : `${note} · `}</span>}
        {line}
      </span>
    </span>
  );
}

function chipsOf(signals: readonly Signal[]): ReactNode {
  if (signals.length === 0) return undefined;
  return (
    <span className={styles.chip}>
      {signals.map((signal) => (
        <StateChip key={signal.state} kind="orgTree" state={signal.state}>
          {signal.words}
        </StateChip>
      ))}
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

function heldWords(member: PilotOrgMemberNode): string | undefined {
  const held = heldByHand(member);
  return held.length === 0 ? undefined : W.byHand(held.map((entry) => W.fields[entry.field]));
}

function memberSignals(member: PilotOrgMemberNode, a: RowActions): Signal[] {
  const held = heldWords(member);
  const mismatch = member.podHeadMismatch ? W.reportsTo(member.managerId === null ? null : (a.names.get(member.managerId) ?? null)) : undefined;
  return [...(held === undefined ? [] : [{ state: 'by_hand', words: held } satisfies Signal]), ...(mismatch === undefined ? [] : [{ state: 'head_mismatch', words: mismatch } satisfies Signal])];
}

function memberLine(member: PilotOrgMemberNode, head: boolean): string {
  const role = member.position?.name ?? member.designation;
  const second = member.position !== null && member.designation !== null && member.designation !== member.position.name ? member.designation : null;
  return [head ? W.headRole : null, role, second, member.directReportCount > 0 ? W.reports(member.directReportCount) : null].filter((part): part is string => part !== null && part !== '').join(' · ');
}

/** The kit Tree's rows for the nodes. */
export function treeRows(nodes: readonly OrgNode[], a: RowActions): TreeNode[] {
  return nodes.map((node): TreeNode => {
    const children = treeRows(node.children, a);
    switch (node.kind) {
      case 'head':
      case 'person': {
        const { member } = node;
        const signals = memberSignals(member, a);
        const chip = chipsOf(signals);
        const trailing = trailingOf({ ...(chip === undefined ? {} : { chip }), name: member.displayName, items: memberItems(member, a) });
        return { id: node.key, textValue: member.displayName, label: <Words name={member.displayName} line={memberLine(member, node.kind === 'head')} signals={signals} />, href: a.personHref(member.personId), draggable: true, ...(trailing === undefined ? {} : { trailing }), children };
      }
      case 'outsideHead':
        // the head of this department works in another: only their name is here, so the row has nothing to change
        return { id: node.key, textValue: node.person.displayName, label: <Words name={node.person.displayName} line={W.headRole} signals={[]} />, href: a.personHref(node.person.id), children };
      case 'pod': {
        const { pod } = node;
        const head = pod.head === null ? undefined : a.members.get(pod.head.id);
        const heldOfHead = head === undefined ? [] : heldByHand(head);
        const heldHead = heldOfHead.length === 0 ? undefined : W.headByHand(heldOfHead.map((entry) => W.fields[entry.field]));
        const signals: Signal[] = [
          ...(heldHead === undefined ? [] : [{ state: 'by_hand', words: heldHead } satisfies Signal]),
          ...(node.headNoManager ? [{ state: 'no_manager', words: W.headNoManager } satisfies Signal] : []),
          ...(node.apart === 0 ? [] : [{ state: 'head_mismatch', words: W.headMismatch(node.apart) } satisfies Signal]),
        ];
        const chip = chipsOf(signals);
        const trailing = trailingOf({ ...(chip === undefined ? {} : { chip }), name: pod.name, items: podItems(pod, a) });
        return { id: node.key, textValue: pod.name, label: <Words name={pod.name} line={W.podLine(pod.head?.displayName ?? null, node.people)} signals={signals} />, ...(trailing === undefined ? {} : { trailing }), children };
      }
      case 'vacant':
        return { id: node.key, textValue: W.vacantName, label: <Words name={W.vacantName} line={W.vacantLine} signals={[]} />, children };
      case 'unassigned':
        return { id: node.key, textValue: W.unassignedName, label: <Words name={W.unassignedName} line={W.unassignedLine(node.count)} signals={[]} />, children };
    }
  });
}
