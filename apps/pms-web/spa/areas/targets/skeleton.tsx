// Targets while its read loads: the route's `pendingComponent`, which the router shows once the load has taken 300 ms. The
// page's own header, toolbar, figures and list, with bars where the data's words will be, in the same boxes. It is
// imported by ./area.ts, so it is in the eager bundle, not the chunk it stands in for: it reaches only the list's parts
// that it shares with the page, never the table, the chart, the drawer or the forms.
import { Button, Card, DataTable } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { PAGE_STATES } from '../../shared/copy.ts';
import { DashRow } from '../_kit/dash.tsx';
import { CardGrid, Page } from '../../shared/layout.tsx';
import { useWorkspace } from '../../shared/workspace.ts';
import { TARGETS } from './copy.ts';
import { TargetFilters } from './list/Filters.tsx';
import styles from './list/list.module.css';
import { TargetCard } from './list/TargetCard.tsx';
import { TEAM_COLUMNS } from './list/teamColumns.ts';
import { Tiles } from './list/Tiles.tsx';
import { istToday } from '../../format.ts';
import { quarterOf, targetsAccess } from './model.ts';

const targetsApi = getRouteApi('/signed-in/targets');

export function TargetsPending(): ReactNode {
  const search = targetsApi.useSearch();
  const { session } = useWorkspace();
  const { admin, manager } = targetsAccess(session.capabilities);
  const team = manager && search.view === 'team';
  const current = (search.scope ?? 'current') === 'current';
  const today = istToday();
  const quarter = quarterOf(today);
  return (
    <Page
      title={TARGETS.title}
      busy
      actions={
        team ? (
          <Button variant="primary" isPending pendingLabel={PAGE_STATES.reloading}>
            {TARGETS.setTarget}
          </Button>
        ) : undefined
      }
    >
      <div className={styles.stack}>
        <div data-tour="targets.views">
          <TargetFilters search={search} manager={manager} view={team ? 'team' : 'mine'} departments={[]} showDepartment={team && admin} period={search.period ?? quarter} currentPeriod={quarter} today={today} />
        </div>
        {current ? <Tiles figures={null} search={search} /> : null}
        {team ? (
          <DashRow height="chart" columns="1">
            <Card as="section" fixed icon="users" heading={TARGETS.team.heading}>
              <DataTable flush caption={TARGETS.team.caption} columns={TEAM_COLUMNS.map((column) => ({ ...column, cell: () => null }))} rows={[]} rowKey={() => ''} loading />
            </Card>
          </DashRow>
        ) : (
          <CardGrid columns={2}>
            <TargetCard target={null} showPeriod={!current} />
            <TargetCard target={null} showPeriod={!current} />
          </CardGrid>
        )}
      </div>
    </Page>
  );
}
