// The alignment tab: the flat list as a hierarchy, to any depth (the indent stops growing at the fifth level, which a row's line then names), a goal under its parent when the parent is listed, else at the top. Each
// row is a 56 high list row (a name and a quiet line, one line each) and a link to the goal's drawer, with its progress bar and its status as a word. A secondary tab, so it loads on its own.
import type { WsOkrObjectiveSummary } from '@pms/contracts/api';
import { cx, ProgressBar, Tree, type TreeNode } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { BAR_TONE, StatusPill } from '../components/chips.tsx';
import { GOALS } from '../copy.ts';
import { goalsHref, type GoalsSearch } from '../model.ts';
import styles from './list.module.css';

/** From this level down a row's indent stops growing (see list.module.css), and its line says which level it is. */
const MARKED_FROM = 5;

function treeOf(items: readonly WsOkrObjectiveSummary[], search: GoalsSearch): TreeNode[] {
  const ids = new Set(items.map((item) => item.id));
  const kids = new Map<string, WsOkrObjectiveSummary[]>();
  const roots: WsOkrObjectiveSummary[] = [];
  for (const item of items) {
    if (item.parentId !== null && ids.has(item.parentId)) kids.set(item.parentId, [...(kids.get(item.parentId) ?? []), item]);
    else roots.push(item);
  }
  const node = (goal: WsOkrObjectiveSummary, depth: number): TreeNode => ({
    id: goal.id,
    textValue: goal.title,
    label: (
      <span className={styles.treeWords}>
        <span className={styles.treeName} title={goal.title}>{goal.title}</span>
        <span className={styles.treeLine}>
          {depth >= MARKED_FROM ? `${GOALS.tree.depth(depth)} · ` : ''}
          {GOALS.tree.line(goal.level === 'department' ? (goal.orgUnit?.name ?? GOALS.levels.department) : GOALS.levels[goal.level], goal.owner.displayName)}
        </span>
      </span>
    ),
    trailing: (
      <span className={styles.treeMeta}>
        <span className={styles.treeBar}>
          <ProgressBar label={GOALS.progressLabel(goal.title)} value={goal.progress} hideLabel size="sm" tone={BAR_TONE[goal.status]} />
        </span>
        <span className={styles.treeStatus}>
          <StatusPill status={goal.status} />
        </span>
      </span>
    ),
    href: goalsHref(search, { objective: goal.id, new: undefined, parent: undefined }),
    children: (kids.get(goal.id) ?? []).map((kid) => node(kid, depth + 1)),
  });
  return roots.map((root) => node(root, 1));
}

export function AlignmentTree({ items, search }: { items: readonly WsOkrObjectiveSummary[]; search: GoalsSearch }): ReactNode {
  // every goal that has aligned goals starts open, so the whole hierarchy is in view
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(items.filter((item) => item.childCount > 0).map((item) => item.id)));
  return (
    <div>
      <Tree label={GOALS.tree.label} lines={2} className={cx(styles.tree)} nodes={treeOf(items, search)} expandedKeys={expanded} onExpandedChange={setExpanded} />
    </div>
  );
}
