// Insights while its read loads: the route's `pendingComponent`, which the router shows once the load has taken 300 ms.
// The page's own header, tabs, bar and body, with bars where the data's words will be, in the same boxes (the parts are
// shared with the page). It is imported by ./area.ts, so it is in the eager bundle, not the chunk it stands in for.
import { Button, DataTable, SkeletonBar, Tabs } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page } from '../../shared/layout.tsx';
import { INSIGHTS } from './copy.ts';
import styles from './insights.module.css';
import { InsightsFilters, OverviewBody, PEOPLE_COLUMNS_EMPTY } from './parts.tsx';

const insightsApi = getRouteApi('/signed-in/insights');

export const INSIGHTS_TABS = [
  { id: 'overview', label: INSIGHTS.tabs.overview },
  { id: 'people', label: INSIGHTS.tabs.people },
] as const;

export function InsightsPending(): ReactNode {
  const search = insightsApi.useSearch();
  const tab = search.tab ?? 'overview';
  return (
    <Page title={INSIGHTS.title} busy actions={<Button variant="primary">{INSIGHTS.download}</Button>}>
      <Tabs aria-label={INSIGHTS.tabs.label} tabs={INSIGHTS_TABS} selectedKey={tab}>
        <div className={styles.stack}>
          <div className={styles.bar}>
            <p className={styles.scope}>
              <SkeletonBar width="40%" />
            </p>
            <InsightsFilters tab={tab} departments={[]} department={undefined} sort={search.sort} dir={search.dir} />
          </div>
          {tab === 'people' ? (
            <DataTable caption={INSIGHTS.people.caption} columns={PEOPLE_COLUMNS_EMPTY} rows={[]} rowKey={() => ''} loading />
          ) : (
            <OverviewBody overview={null} search={search} />
          )}
        </div>
      </Tabs>
    </Page>
  );
}
