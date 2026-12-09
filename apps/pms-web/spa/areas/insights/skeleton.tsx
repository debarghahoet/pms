// Insights while its read loads: the route's `pendingComponent`, which the router shows once the load has taken 300 ms.
// The page's own header, tabs, bar and body, with bars where the data's words will be, in the same boxes (the overview's
// parts and the table's column widths are shared with the page). It is imported by ./area.ts, so it is in the eager
// bundle, not the chunk it stands in for: it reaches only what draws boxes, never the table's cells or the drawers.
import { Button, SkeletonBar, Tabs } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { PAGE_STATES } from '../../shared/copy.ts';
import { Page } from '../../shared/layout.tsx';
import { InsightsFilters } from './components/filters/InsightsFilters.tsx';
import { OverviewBody } from './components/overview/OverviewBody.tsx';
import { PeopleLoading } from './components/people/PeopleLoading.tsx';
import { ScopeBar } from './components/ScopeBar.tsx';
import { Stack } from './components/Stack.tsx';
import { INSIGHTS } from './copy.ts';
import { INSIGHTS_TABS } from './tabs.ts';

const insightsApi = getRouteApi('/signed-in/insights');

export function InsightsPending(): ReactNode {
  const search = insightsApi.useSearch();
  const tab = search.tab ?? 'overview';
  // the header keeps its primary action's box (a pending button is its loaded size), so the title row never moves
  return (
    <Page
      title={INSIGHTS.title}
      busy
      actions={
        <Button variant="primary" isPending pendingLabel={PAGE_STATES.reloading}>
          {INSIGHTS.download}
        </Button>
      }
    >
      <Tabs aria-label={INSIGHTS.tabs.label} tabs={INSIGHTS_TABS} selectedKey={tab}>
        <Stack>
          <ScopeBar scope={<SkeletonBar width="40%" />}>
            <InsightsFilters tab={tab} departments={[]} department={undefined} sort={search.sort} dir={search.dir} />
          </ScopeBar>
          {tab === 'people' ? <PeopleLoading /> : <OverviewBody overview={null} search={search} />}
        </Stack>
      </Tabs>
    </Page>
  );
}
