import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { PRODUCT } from '../../routing/product.ts';
import { KEPT_FRESH_MS } from '../../shared/load.ts';
import { departmentPeriodsQuery, personKpisQuery } from '../../shared/pilotKpis.ts';
import { PEOPLE } from './copy.ts';
import { peopleSearch } from './model.ts';
import { loadDepartments, loadPerson, personAdminQuery, personQuery, pilotKekaMismatchesQuery, pilotSigninAttentionQuery } from './queries.ts';
import { PeoplePending, PersonPending } from './skeleton.tsx';

const PeoplePage = lazyPage(() => import('./pages.tsx'), 'PeoplePage');
const PersonPage = lazyPage(() => import('./pages.tsx'), 'PersonPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const peopleRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/people',
  staticData: { title: PEOPLE.title },
  validateSearch: peopleSearch,
  // The page's own read is the departments, which every view needs for names and filters. The lists (the directory, the
  // admin table) are read where they are shown, with their filters in their keys: a search that changes the address
  // must not reload the page under the typing, and opening a person or a form (`person`, `edit`, `add`, `dept`) must
  // leave the list as it is. An address that names a person (`?person=`) reads them with the page (not a loader dependency), so the drawer it
  // opens is drawn whole, its buttons and all, from its first frame instead of guessing at them.
  loader: {
    handler: async ({ context, location }) => {
      const { person } = peopleSearch(location.search as Record<string, unknown>);
      const admin = context.session.capabilities.includes('workspace.admin');
      const [departments] = await Promise.all([
        loadDepartments(context.queryClient, context.api),
        person === undefined ? undefined : context.queryClient.prefetchQuery({ staleTime: KEPT_FRESH_MS, ...personQuery(context.api, person) }),
        person === undefined || !admin ? undefined : context.queryClient.prefetchQuery({ staleTime: KEPT_FRESH_MS, ...personAdminQuery(context.api, person) }),
        // the pilot's departments table has a column of each department's default KPI period: read with the page, so the column is whole at the first paint and no row changes height when it arrives
        PRODUCT === 'pilot' && admin ? context.queryClient.prefetchQuery({ staleTime: KEPT_FRESH_MS, retry: false, ...departmentPeriodsQuery(context.api) }) : undefined,
        // the notice over the admin table and the lines in a person's details, there from the first paint or not at all
        PRODUCT === 'pilot' && admin ? context.queryClient.prefetchQuery({ staleTime: KEPT_FRESH_MS, retry: false, ...pilotKekaMismatchesQuery(context.api) }) : undefined,
        PRODUCT === 'pilot' && admin ? context.queryClient.prefetchQuery({ staleTime: KEPT_FRESH_MS, retry: false, ...pilotSigninAttentionQuery(context.api) }) : undefined,
      ]);
      return departments;
    },
    staleReloadMode: 'blocking',
  },
  pendingComponent: PeoplePending,
  component: PeoplePage,
});

const personRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/people/$id',
  staticData: { title: PEOPLE.details.title },
  // An admin's page also shows the state and the header's actions, from the admin's read: read it with the page, so they
  // are there at first paint and never push the page down when they arrive. A failure there is the page's to live with.
  loader: {
    handler: async ({ context, params }) => {
      const admin = context.session.capabilities.includes('workspace.admin');
      const [loaded] = await Promise.all([
        loadPerson(context.queryClient, context.api, params.id),
        admin ? context.queryClient.prefetchQuery({ staleTime: KEPT_FRESH_MS, ...personAdminQuery(context.api, params.id) }) : undefined,
        // the pilot's KPIs section is read with the page, so it is there from the first frame or not at all (people/person/PilotKpis.tsx)
        PRODUCT === 'pilot' ? context.queryClient.prefetchQuery({ staleTime: KEPT_FRESH_MS, retry: false, ...personKpisQuery(context.api, params.id) }) : undefined,
        PRODUCT === 'pilot' && admin ? context.queryClient.prefetchQuery({ staleTime: KEPT_FRESH_MS, retry: false, ...pilotKekaMismatchesQuery(context.api) }) : undefined,
        PRODUCT === 'pilot' && admin ? context.queryClient.prefetchQuery({ staleTime: KEPT_FRESH_MS, retry: false, ...pilotSigninAttentionQuery(context.api) }) : undefined,
      ]);
      return loaded;
    },
    staleReloadMode: 'blocking',
  },
  pendingComponent: PersonPending,
  component: PersonPage,
});

/** People: the directory for everyone, the people admin, departments and invitations for admins (docs/dev/workspace-ui.md). */
export const peopleArea = {
  id: 'people',
  routes: [peopleRoute, personRoute],
  prefetch: PeoplePage.preload,
} as const satisfies Area;
