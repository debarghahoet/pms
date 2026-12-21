// The people page (`/people`): the directory for everyone, and for an admin the figures, the people admin and the
// departments as tabs. The view, its filters and the page are in the address (`?view=`), and every overlay (a person's
// details, the add and edit drawers, the department dialog) has a key of its own, so any state of the page can be
// bookmarked, shared and returned to with Back.
import { Button, Menu, type MenuAction } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { type ReactNode, useEffect } from 'react';
import { PRODUCT } from '../../../routing/product.ts';
import { Page, PageError } from '../../../shared/layout.tsx';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { usePersonActions } from '../actions/usePersonActions.tsx';
import { Tiles } from '../components/Tiles.tsx';
import { PEOPLE } from '../copy.ts';
import { preloadAdmin, preloadPerson } from '../lazy.ts';
import { filtersOf, hrefWith, type PeopleSearch, type PeopleView } from '../model.ts';
import { rosterQuery } from '../queries.ts';
import { PeopleOverlays } from './PeopleOverlays.tsx';
import { PeopleViews } from './PeopleViews.tsx';
import { usePeopleOverlays } from './usePeopleOverlays.ts';

const peopleApi = getRouteApi('/signed-in/people');

export function PeoplePage(): ReactNode {
  const { data, outOfDate } = peopleApi.useLoaderData();
  const search = peopleApi.useSearch();
  const router = useRouter();
  const { api, session } = useWorkspace();
  const viewOnly = useViewOnly();
  const admin = session.capabilities.includes('workspace.admin');
  const overlays = usePeopleOverlays(search, admin);

  // the overlays' code is fetched once the page is up, so the first press opens one at once
  useEffect(() => {
    void preloadPerson();
    if (admin) void preloadAdmin();
  }, [admin]);

  /** Changes keys of the address in place (a filter, a page): the history keeps one entry, so Back leaves the page. */
  const setSearch = (patch: Partial<PeopleSearch>): void =>
    void router.navigate({ to: '.', search: (prev: Record<string, unknown>) => ({ ...prev, page: undefined, ...patch }), replace: true });
  /** Opens one thing over the list as a new entry, so Back closes it. */
  const openEdit = (id: string): void => void router.navigate({ to: '.', search: (prev: Record<string, unknown>) => ({ ...prev, person: undefined, edit: id }) });
  const actions = usePersonActions({ onEdit: openEdit });
  // the figures above the views count everyone, whatever the table below is filtered to; its key is the admin table's own first page
  const totals = useQuery({ ...rosterQuery(api, filtersOf({}, true)), enabled: admin });

  if (data === null) {
    return (
      <Page title={PEOPLE.title} purpose={PEOPLE.purpose[admin ? (search.view ?? 'directory') : 'directory']}>
        <PageError>{PEOPLE.failed}</PageError>
      </Page>
    );
  }
  const departments = data.items;
  const view: PeopleView = admin ? (search.view ?? 'directory') : 'directory';
  const personHref = (id: string): string => hrefWith(search, { person: id, edit: undefined, add: undefined });

  // the header holds the one filled action of the view; the other ways to add are in the quiet menu beside it (never in the toolbar)
  const onDepartments = admin && view === 'departments';
  const onTree = PRODUCT === 'pilot' && admin && view === 'tree';
  const write = viewOnlyProps(viewOnly);
  const reason = viewOnly ? { disabledReason: PEOPLE.viewOnly } : {};
  /** The pilot's drawers on the tree have keys of their own: a new entry, so Back closes them. */
  const openTreeDrawer = (key: 'pod' | 'position'): void => void router.navigate({ to: '.', search: (prev: Record<string, unknown>) => ({ ...prev, [key]: 'new' }) });
  const moreItems: MenuAction[] = onTree
    ? [{ id: 'add-position', label: PEOPLE.tree.addPosition, onAction: () => openTreeDrawer('position'), ...reason }]
    : onDepartments
      ? []
      : [{ id: 'add-many', label: PEOPLE.admin.addMany, onAction: () => overlays.add.open('many'), ...reason }];
  const headerActions = !admin || (onTree && departments.length === 0) ? null : (
    <>
      <Button variant="primary" data-tour="people.primary" {...write} onPress={() => (onTree ? openTreeDrawer('pod') : onDepartments ? overlays.dept.open('new') : overlays.add.open('one'))}>
        {onTree ? PEOPLE.tree.addPod : onDepartments ? PEOPLE.departments.add : PEOPLE.admin.add}
      </Button>
      {moreItems.length === 0 ? null : <Menu kind="more" label={PEOPLE.moreActions} items={moreItems} align="end" />}
    </>
  );

  return (
    <Page title={PEOPLE.title} purpose={PEOPLE.purpose[view]} actions={headerActions}>
      {outOfDate ? <PageError variant="warning" /> : null}
      <PeopleViews
        admin={admin}
        view={view}
        search={search}
        departments={departments}
        setSearch={setSearch}
        personHref={personHref}
        actions={actions}
        tiles={admin ? <Tiles roster={totals.data} departments={departments} search={search} failed={totals.isError && totals.data === undefined} /> : undefined}
      />
      <PeopleOverlays overlays={overlays} search={search} admin={admin} departments={departments} actions={actions} onEdit={openEdit} personHref={personHref} />
      {actions.dialogs}
    </Page>
  );
}
