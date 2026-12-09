// Targets while its read loads: the route's `pendingComponent`, which the router shows once the load has taken 300 ms. The
// page's own header, tabs, figures, filters and list, with bars where the data's words will be, in the same boxes. It is
// imported by ./area.ts, so it is in the eager bundle, not the chunk it stands in for.
import { DataTable, Tabs } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { CardGrid, Page } from '../../shared/layout.tsx';
import { useWorkspace } from '../../shared/workspace.ts';
import { TargetCard } from './card.tsx';
import { TARGETS } from './copy.ts';
import { PaceBreakdown, TargetFilters, TEAM_COLUMNS, Tiles } from './parts.tsx';
import styles from './targets.module.css';

const targetsApi = getRouteApi('/signed-in/targets');

export function TargetsPending(): ReactNode {
  const search = targetsApi.useSearch();
  const { session } = useWorkspace();
  const admin = session.capabilities.includes('workspace.admin');
  const manager = admin || session.capabilities.includes('workspace.manager');
  const team = manager && search.view === 'team';
  const scope = search.scope ?? 'current';
  const body = (
    <div className={styles.stack}>
      {scope === 'current' ? <Tiles figures={null} search={search} /> : null}
      {scope === 'current' ? <PaceBreakdown targets={null} /> : null}
      <TargetFilters search={search} departments={[]} showDepartment={team && admin} />
      {team ? (
        <DataTable caption={TARGETS.team.caption} columns={TEAM_COLUMNS.map((column) => ({ ...column, cell: () => null }))} rows={[]} rowKey={() => ''} loading />
      ) : (
        <CardGrid columns={2}>
          <TargetCard target={null} />
          <TargetCard target={null} />
        </CardGrid>
      )}
    </div>
  );
  return (
    <Page title={TARGETS.title} busy>
      {manager ? (
        <Tabs
          aria-label={TARGETS.tabs.label}
          selectedKey={team ? 'team' : 'mine'}
          tabs={[
            { id: 'mine', label: TARGETS.tabs.mine },
            { id: 'team', label: TARGETS.tabs.team },
          ]}
        >
          {body}
        </Tabs>
      ) : (
        body
      )}
    </Page>
  );
}
