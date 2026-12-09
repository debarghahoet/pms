// What a tab shows below its figures: the goals as a table, or as the alignment tree (an empty tab is the card's own, ./EmptyGoals.tsx). The tree is a
// secondary tab, so it loads on its own, in a skeleton of the same box.
import type { WsOkrObjectiveSummary } from '@pms/contracts/api';
import { type ReactNode, Suspense } from 'react';
import { SkeletonRows } from '../../../shared/layout.tsx';
import { Muted } from '../components/text.tsx';
import { GOALS, type GoalsView } from '../copy.ts';
import { AlignmentTree } from '../lazy.ts';
import type { GoalsSearch } from '../model.ts';
import { GoalsTable } from './GoalsTable.tsx';

export interface GoalsListProps {
  view: GoalsView;
  items: readonly WsOkrObjectiveSummary[];
  search: GoalsSearch;
  truncated: boolean;
}

export function GoalsList({ view, items, search, truncated }: GoalsListProps): ReactNode {
  return (
    <>
      {view === 'alignment' ? (
        <Suspense fallback={<SkeletonRows />}>
          <AlignmentTree items={items} search={search} />
        </Suspense>
      ) : (
        <GoalsTable view={view} items={items} search={search} />
      )}
      {truncated ? <Muted as="p">{GOALS.truncated}</Muted> : null}
    </>
  );
}
