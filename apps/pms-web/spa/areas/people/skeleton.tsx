// People while its read loads: the route's `pendingComponent`, which the router shows once the load has taken 300 ms. The
// page's own header, tabs (for an admin), filters and a table of bars, in the boxes the loaded page uses. It is imported
// by ./area.ts, so it is in the eager bundle, not the chunk it stands in for.
import { Card, DataTable, Tabs, Toolbar } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page } from '../../shared/layout.tsx';
import { useWorkspace } from '../../shared/workspace.ts';
import { PEOPLE } from './copy.ts';
import { filtersOf } from './model.ts';
import { FilterBar, PersonBodySkeleton, Tiles } from './parts.tsx';
import styles from './people.module.css';

const peopleApi = getRouteApi('/signed-in/people');

/** The tables' columns, as cells of nothing: the skeleton's table has the loaded table's column boxes. */
const DIRECTORY = (['person', 'designation', 'department', 'manager'] as const).map((id) => ({ id, header: PEOPLE.directory.columns[id], cell: () => null }));
const ROSTER = (['person', 'department', 'manager', 'state', 'actions'] as const).map((id) => ({ id, header: PEOPLE.admin.columns[id], cell: () => null, ...(id === 'actions' ? { hideHeader: true } : {}) }));
const DEPARTMENTS = (['name', 'parent', 'head', 'people', 'actions'] as const).map((id) => ({ id, header: PEOPLE.departments.columns[id], cell: () => null, ...(id === 'actions' ? { hideHeader: true } : {}) }));

export function PeoplePending(): ReactNode {
  const search = peopleApi.useSearch();
  const { session } = useWorkspace();
  const admin = session.capabilities.includes('workspace.admin');
  const view = admin ? (search.view ?? 'directory') : 'directory';
  const filters = filtersOf(search, view === 'admin');
  const body = (
    <div className={styles.stack}>
      {view === 'departments' ? (
        <Toolbar aria-label={PEOPLE.departments.caption} />
      ) : (
        <FilterBar
          label={view === 'admin' ? PEOPLE.filters.adminLabel : PEOPLE.filters.label}
          q={filters.q}
          department={filters.department}
          state={filters.state}
          showState={view === 'admin'}
          departments={[]}
          onChange={() => undefined}
        />
      )}
      <DataTable
        caption={view === 'admin' ? PEOPLE.admin.caption : view === 'departments' ? PEOPLE.departments.caption : PEOPLE.directory.caption}
        columns={view === 'admin' ? ROSTER : view === 'departments' ? DEPARTMENTS : DIRECTORY}
        rows={[]}
        rowKey={() => ''}
        loading
      />
    </div>
  );
  return (
    <Page title={PEOPLE.title} busy>
      {admin ? <Tiles roster={undefined} departments={undefined} search={search} /> : null}
      {admin ? (
        <Tabs
          aria-label={PEOPLE.tabs.label}
          selectedKey={view}
          tabs={[
            { id: 'directory', label: PEOPLE.tabs.directory },
            { id: 'admin', label: PEOPLE.tabs.admin },
            { id: 'departments', label: PEOPLE.tabs.departments },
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

/** A person's page while it loads: the header, and the details' head and rows as the loaded page has them. */
export function PersonPending(): ReactNode {
  const { session } = useWorkspace();
  return (
    <Page title={PEOPLE.details.title} back={PEOPLE.details.page.back} busy>
      <Card>
        <PersonBodySkeleton admin={session.capabilities.includes('workspace.admin')} />
      </Card>
    </Page>
  );
}
