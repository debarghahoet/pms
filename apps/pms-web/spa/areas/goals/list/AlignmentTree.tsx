// The alignment tab: the flat list as a hierarchy, a goal under its parent when the parent is listed, else at the top. Each
// row is a link to the goal's drawer, with its progress bar and its status as a word. A secondary tab, so it loads on its own.
import type { WsOkrObjectiveSummary } from '@pms/contracts/api';
import { ProgressBar, Tree, type TreeNode } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { BAR_TONE, StatusPill } from '../components/chips.tsx';
import { Muted, Name, Words } from '../components/text.tsx';
import { GOALS } from '../copy.ts';
import { goalsHref, type GoalsSearch } from '../model.ts';
import styles from './list.module.css';

function treeOf(items: readonly WsOkrObjectiveSummary[], search: GoalsSearch): TreeNode[] {
  const ids = new Set(items.map((item) => item.id));
  const kids = new Map<string, WsOkrObjectiveSummary[]>();
  const roots: WsOkrObjectiveSummary[] = [];
  for (const item of items) {
    if (item.parentId !== null && ids.has(item.parentId)) kids.set(item.parentId, [...(kids.get(item.parentId) ?? []), item]);
    else roots.push(item);
  }
  const node = (goal: WsOkrObjectiveSummary): TreeNode => ({
    id: goal.id,
    textValue: goal.title,
    label: (
      <Words>
        <Name>{goal.title}</Name>
        <Muted>{GOALS.tree.line(goal.level === 'department' ? (goal.orgUnit?.name ?? GOALS.levels.department) : GOALS.levels[goal.level], goal.owner.displayName)}</Muted>
      </Words>
    ),
    trailing: (
      <span className={styles.treeMeta}>
        <span className={styles.treeBar}>
          <ProgressBar label={GOALS.progressLabel(goal.title)} value={goal.progress} hideLabel size="sm" tone={BAR_TONE[goal.status]} />
        </span>
        <StatusPill status={goal.status} />
      </span>
    ),
    href: goalsHref(search, { objective: goal.id, new: undefined, parent: undefined }),
    children: (kids.get(goal.id) ?? []).map(node),
  });
  return roots.map(node);
}

export function AlignmentTree({ items, search }: { items: readonly WsOkrObjectiveSummary[]; search: GoalsSearch }): ReactNode {
  // every goal that has others aligned under it starts open, so the whole hierarchy is in view
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(items.filter((item) => item.childCount > 0).map((item) => item.id)));
  return (
    <div className="motion-rise">
      <Tree label={GOALS.tree.label} nodes={treeOf(items, search)} expandedKeys={expanded} onExpandedChange={setExpanded} />
    </div>
  );
}
