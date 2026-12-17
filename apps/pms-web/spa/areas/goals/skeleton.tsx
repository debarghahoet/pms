// Goals while its read loads: the route's `pendingComponent`, which the router shows once the load has taken 300 ms. The
// page's own header, tabs, toolbar, figures and cards at the dashboard's row heights, with bars where the data's words will be,
// in the same boxes. It is imported by ./area.ts, so it is in the eager bundle, not the chunk it stands in for.
import { Card, DataTable, SkeletonBar, Tabs } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page, SkeletonAction } from '../../shared/layout.tsx';
import { useWorkspace } from '../../shared/workspace.ts';
import { Dash, DashRow } from '../_kit/dash.tsx';
import { GOALS } from './copy.ts';
import { ApprovalsSkeleton } from './list/ApprovalsSkeleton.tsx';
import { columnsFor } from './list/columns.ts';
import { Filters } from './list/Filters.tsx';
import { Overview } from './list/Overview.tsx';
import { canApprove } from './model.ts';
import { tabsFor } from './tabs.ts';

const goalsApi = getRouteApi('/signed-in/goals');

export function GoalsPending(): ReactNode {
  const search = goalsApi.useSearch();
  const { session } = useWorkspace();
  const manager = canApprove(session.capabilities);
  const view = search.view ?? 'mine';
  const body = (
    <Dash>
      <Filters search={search} period={search.period ?? ''} periods={[]} />
      <DashRow height="chart" columns="1">
        <Card as="section" fixed icon="goal" heading={GOALS.table.heading[view]} moreHeld>
          {view === 'alignment' ? (
            <SkeletonBar width="100%" />
          ) : (
            <DataTable loading flush caption={GOALS.tableCaption[view]} columns={columnsFor(view).map((column) => ({ ...column, cell: () => null }))} rows={[]} rowKey={() => ''} />
          )}
        </Card>
      </DashRow>
      {view === 'team' ? <ApprovalsSkeleton /> : null}
      {view === 'drafts' ? null : <Overview summary={null} previous={undefined} weekly={null} search={search} waiting={manager ? null : undefined} chart={false} elapsed={null} />}
      {view === 'drafts' || view === 'alignment' ? null : (
        <DashRow height="panel" columns="1">
          <Card as="section" fixed icon="line-chart" heading={GOALS.chart.title(GOALS.tiles.average)} moreHeld>
            <SkeletonBar width="100%" />
          </Card>
        </DashRow>
      )}
    </Dash>
  );
  // the header keeps its primary action's box (a pending button is its loaded size), so the title row never moves
  return (
    <Page
      title={GOALS.title}
      purpose={GOALS.purpose[view]}
      busy
      actions={
        <SkeletonAction icon="plus">{GOALS.newGoal}</SkeletonAction>
      }
    >
      <Tabs aria-label={GOALS.tabs.label} selectedKey={view} tabs={tabsFor(manager || view === 'team')}>
        {body}
      </Tabs>
    </Page>
  );
}
