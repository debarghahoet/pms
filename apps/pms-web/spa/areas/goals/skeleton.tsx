// Goals while its read loads: the route's `pendingComponent`, which the router shows once the load has taken 300 ms. The
// page's own header, tabs, filters, figures and list, with bars where the data's words will be, in the same boxes. It is
// imported by ./area.ts, so it is in the eager bundle, not the chunk it stands in for.
import { Button, DataTable, Tabs } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { PAGE_STATES } from '../../shared/copy.ts';
import { Page, Section, SkeletonRows } from '../../shared/layout.tsx';
import { GOALS } from './copy.ts';
import { APPROVAL_COLUMNS, columnsFor, Filters, StatusBreakdown, Tiles, WeightLine } from './parts.tsx';
import styles from './goals.module.css';
import { tabsFor } from './tabs.ts';
import { useWorkspace } from '../../shared/workspace.ts';

const goalsApi = getRouteApi('/signed-in/goals');

export function GoalsPending(): ReactNode {
  const search = goalsApi.useSearch();
  const { session } = useWorkspace();
  const manager = session.capabilities.includes('workspace.manager') || session.capabilities.includes('workspace.admin');
  const view = search.view ?? 'mine';
  const body = (
    <div className={styles.stack}>
      {view === 'drafts' ? null : <Tiles summary={null} previous={undefined} search={search} waiting={manager ? null : undefined} />}
      {view === 'drafts' ? null : <StatusBreakdown summary={null} />}
      {view === 'mine' ? <WeightLine total={null} search={search} /> : null}
      <Filters search={search} period={search.period ?? ''} periods={[]} />
      {view === 'team' ? (
        <Section title={GOALS.approvals.title} note={GOALS.approvals.note}>
          <DataTable caption={GOALS.tableCaption.approvals} columns={APPROVAL_COLUMNS.map((column) => ({ ...column, cell: () => null }))} rows={[]} rowKey={() => ''} loading />
        </Section>
      ) : null}
      {view === 'alignment' ? (
        <SkeletonRows />
      ) : (
        <DataTable caption={GOALS.title} columns={columnsFor(view).map((column) => ({ ...column, cell: () => null }))} rows={[]} rowKey={() => ''} loading />
      )}
    </div>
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
