// The body of one tab: the headline figures, the status breakdown, the weight line (My goals), the filters, the approvals
// waiting (Team) and the list. Presentational: the page reads the data and hands it down.
import type { WsOkrContext, WsOkrLevel, WsOkrList } from '@pms/contracts/api';
import { type ReactNode, Suspense } from 'react';
import { PageError, Section } from '../../../shared/layout.tsx';
import { GOALS, type GoalsView } from '../copy.ts';
import { Approvals } from '../lazy.ts';
import { type GoalsSearch } from '../model.ts';
import { periodKeys } from '../options.ts';
import { ApprovalsSkeleton } from './ApprovalsSkeleton.tsx';
import { Filters } from './Filters.tsx';
import { GoalsList } from './GoalsList.tsx';
import { StatusBreakdown } from './StatusBreakdown.tsx';
import { Tiles } from './Tiles.tsx';
import { WeightLine } from './WeightLine.tsx';
import { ViewStack } from './ViewStack.tsx';

export interface ViewBodyProps {
  view: GoalsView;
  search: GoalsSearch;
  data: WsOkrList;
  context: WsOkrContext | null;
  /** The goals waiting for this person's approval, or null when they could not be read; undefined for someone who approves nothing. */
  approvals: WsOkrList | null | undefined;
  /** A manager or an admin: the fourth figure is what waits for them. */
  manager: boolean;
  onCreate: (level: WsOkrLevel) => void;
}

export function ViewBody({ view, search, data, context, approvals, manager, onCreate }: ViewBodyProps): ReactNode {
  return (
    <ViewStack>
      {view === 'drafts' ? null : <Tiles summary={data.summary} previous={data.previous} search={search} waiting={manager ? (approvals?.items.length ?? null) : undefined} />}
      {view === 'drafts' ? null : <StatusBreakdown summary={data.summary} />}
      {view === 'mine' && data.summary.weightTotal !== null ? <WeightLine total={data.summary.weightTotal} search={search} /> : null}
      <Filters search={search} period={data.periodKey} periods={periodKeys(context, data.periodKey)} />
      {view === 'team' ? (
        approvals != null ? (
          <Suspense fallback={<ApprovalsSkeleton />}>
            <Approvals items={approvals.items} search={search} />
          </Suspense>
        ) : (
          // the waiting list couldn't be read: say so in its own place, with the way to read it again, never a silent gap
          <Section title={GOALS.approvals.title} note={GOALS.approvals.note}>
            <PageError>{GOALS.approvals.failed}</PageError>
          </Section>
        )
      ) : null}
      <div data-tour="goals.list">
        <GoalsList view={view} items={data.items} summaryTotal={data.summary.total} period={data.periodKey} search={search} context={context} truncated={data.truncated} onCreate={onCreate} />
      </div>
    </ViewStack>
  );
}
