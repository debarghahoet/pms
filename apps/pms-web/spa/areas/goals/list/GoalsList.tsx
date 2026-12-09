// What a tab shows below its figures: the goals as a table, or as the alignment tree, or the designed empty state. The tree is a
// secondary tab, so it loads on its own, in a skeleton of the same box.
import type { WsOkrContext, WsOkrLevel, WsOkrObjectiveSummary } from '@pms/contracts/api';
import { type ReactNode, Suspense } from 'react';
import { SkeletonRows } from '../../../shared/layout.tsx';
import { Muted } from '../components/text.tsx';
import { GOALS, type GoalsView } from '../copy.ts';
import { AlignmentTree } from '../lazy.ts';
import type { GoalsSearch } from '../model.ts';
import { EmptyGoals } from './EmptyGoals.tsx';
import { GoalsTable } from './GoalsTable.tsx';

export interface GoalsListProps {
  view: GoalsView;
  items: readonly WsOkrObjectiveSummary[];
  /** How many goals the quarter has before the status filter, so an empty result can say the filter hid them. */
  summaryTotal: number;
  period: string;
  search: GoalsSearch;
  context: WsOkrContext | null;
  truncated: boolean;
  onCreate: (level: WsOkrLevel) => void;
}

export function GoalsList({ view, items, summaryTotal, period, search, context, truncated, onCreate }: GoalsListProps): ReactNode {
  if (items.length === 0) {
    return <EmptyGoals view={view} period={period} search={search} context={context} filteredOut={search.status !== undefined && summaryTotal > 0} onCreate={onCreate} />;
  }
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
