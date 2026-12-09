// People while its read loads: the route's `pendingComponent`, which the router shows once the load has taken 300 ms. The
// page's own header, tabs (for an admin), filters and a table of bars, in the boxes the loaded page uses. It is imported
// by ./area.ts, so it is in the eager bundle, not the chunk it stands in for.
import { Card, Tabs } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page } from '../../shared/layout.tsx';
import { useWorkspace } from '../../shared/workspace.ts';
import { ListSkeleton } from './components/ListSkeleton.tsx';
import { Tiles } from './components/Tiles.tsx';
import { VIEW_TABS } from './components/viewTabs.ts';
import { PEOPLE } from './copy.ts';
import { filtersOf } from './model.ts';
import { PersonBodySkeleton } from './person/PersonBodySkeleton.tsx';

const peopleApi = getRouteApi('/signed-in/people');

export function PeoplePending(): ReactNode {
  const search = peopleApi.useSearch();
  const { session } = useWorkspace();
  const admin = session.capabilities.includes('workspace.admin');
  const view = admin ? (search.view ?? 'directory') : 'directory';
  const body = <ListSkeleton view={view} filters={filtersOf(search, view === 'admin')} />;
  return (
    <Page title={PEOPLE.title} busy>
      {admin ? <Tiles roster={undefined} departments={undefined} search={search} /> : null}
      {admin ? (
        <Tabs
          aria-label={PEOPLE.tabs.label}
          selectedKey={view}
          tabs={VIEW_TABS}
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
