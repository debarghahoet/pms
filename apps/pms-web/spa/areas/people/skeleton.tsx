// People while its read loads: the route's `pendingComponent`, which the router shows once the load has taken 300 ms. The
// page's own header, tabs (for an admin), filters and a table of bars, in the boxes the loaded page uses. It is imported
// by ./area.ts, so it is in the eager bundle, not the chunk it stands in for.
import { Card, SummaryRow, Tabs } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page, SkeletonAction, SkeletonMore } from '../../shared/layout.tsx';
import { useWorkspace } from '../../shared/workspace.ts';
import { ListSkeleton } from './components/ListSkeleton.tsx';
import { Tiles } from './components/Tiles.tsx';
import { VIEW_TABS } from './components/viewTabs.ts';
import { PEOPLE } from './copy.ts';
import { filtersOf } from './model.ts';
import { OrgTreeSkeleton } from './tree/OrgTreeSkeleton.tsx';
import { PersonBodySkeleton } from './person/PersonBodySkeleton.tsx';
import { summaryColumns } from './person/summaryColumns.tsx';

const peopleApi = getRouteApi('/signed-in/people');

export function PeoplePending(): ReactNode {
  const search = peopleApi.useSearch();
  const { session } = useWorkspace();
  const admin = session.capabilities.includes('workspace.admin');
  const view = admin ? (search.view ?? 'directory') : 'directory';
  const tiles = admin ? <Tiles roster={undefined} departments={undefined} search={search} /> : undefined;
  const body = view === 'tree' ? <OrgTreeSkeleton selected={search.dept} /> : <ListSkeleton view={view} filters={filtersOf(search, view === 'admin')} tiles={tiles} />;
  return (
    <Page
      title={PEOPLE.title}
      purpose={PEOPLE.purpose[view]}
      busy
      actions={
        admin ? (
          <>
            <SkeletonAction>{view === 'tree' ? PEOPLE.tree.addPod : view === 'departments' ? PEOPLE.departments.add : PEOPLE.admin.add}</SkeletonAction>
            {view === 'departments' ? null : <SkeletonMore />}
          </>
        ) : undefined
      }
    >
      {admin ? (
        <Tabs aria-label={PEOPLE.tabs.label} selectedKey={view} tabs={VIEW_TABS}>
          {body}
        </Tabs>
      ) : (
        body
      )}
    </Page>
  );
}

/** A person's page while it loads: the header, the summary row with a bar in each column, and the details card as the loaded page has it. */
export function PersonPending(): ReactNode {
  const { session } = useWorkspace();
  const admin = session.capabilities.includes('workspace.admin');
  return (
    <Page title={PEOPLE.details.title} purpose={PEOPLE.details.purpose} back={PEOPLE.details.page.back} busy>
      <SummaryRow aria-label={PEOPLE.details.summary} columns={summaryColumns(null, admin ? null : undefined, () => '')} />
      {admin ? (
        <Card>
          <PersonBodySkeleton admin where="page" />
        </Card>
      ) : null}
    </Page>
  );
}
