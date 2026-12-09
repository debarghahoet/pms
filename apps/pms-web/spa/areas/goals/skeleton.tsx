// Goals while its read loads: the route's `pendingComponent`, which the router shows once the load has taken 300 ms. The
// page's own header, tabs, filters, figures and list, with bars where the data's words will be, in the same boxes. It is
// imported by ./area.ts, so it is in the eager bundle, not the chunk it stands in for.
import { Button, DataTable, Tabs } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { PAGE_STATES } from '../../shared/copy.ts';
import { Page, SkeletonRows } from '../../shared/layout.tsx';
import { useWorkspace } from '../../shared/workspace.ts';
import { GOALS } from './copy.ts';
import { ApprovalsSkeleton } from './list/ApprovalsSkeleton.tsx';
import { columnsFor } from './list/columns.ts';
import { Filters } from './list/Filters.tsx';
import { StatusBreakdown } from './list/StatusBreakdown.tsx';
import { Tiles } from './list/Tiles.tsx';
import { ViewStack } from './list/ViewStack.tsx';
import { WeightLine } from './list/WeightLine.tsx';
import { canApprove } from './model.ts';
import { tabsFor } from './tabs.ts';

const goalsApi = getRouteApi('/signed-in/goals');

export function GoalsPending(): ReactNode {
  const search = goalsApi.useSearch();
  const { session } = useWorkspace();
  const manager = canApprove(session.capabilities);
  const view = search.view ?? 'mine';
  const body = (
    <ViewStack>
      {view === 'drafts' ? null : <Tiles summary={null} previous={undefined} search={search} waiting={manager ? null : undefined} />}
      {view === 'drafts' ? null : <StatusBreakdown summary={null} />}
      {view === 'mine' ? <WeightLine total={null} search={search} /> : null}
      <Filters search={search} period={search.period ?? ''} periods={[]} />
      {view === 'team' ? <ApprovalsSkeleton /> : null}
      {view === 'alignment' ? (
        <SkeletonRows />
      ) : (
        <DataTable caption={GOALS.tableCaption[view]} columns={columnsFor(view).map((column) => ({ ...column, cell: () => null }))} rows={[]} rowKey={() => ''} loading />
      )}
    </ViewStack>
  );
  // the header keeps its primary action's box (a pending button is its loaded size), so the title row never moves
  return (
    <Page
      title={GOALS.title}
      busy
      actions={
        <Button variant="primary" isPending pendingLabel={PAGE_STATES.reloading}>
          {GOALS.newGoal}
        </Button>
      }
    >
      <Tabs aria-label={GOALS.tabs.label} selectedKey={view} tabs={tabsFor(manager || view === 'team')}>
        {body}
      </Tabs>
    </Page>
  );
}
