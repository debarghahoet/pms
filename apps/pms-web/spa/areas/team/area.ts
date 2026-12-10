import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { TEAM } from './copy.ts';
import { loadTeam, loadTeamPerson } from './queries.ts';
import { personSearch, teamSearch } from './route.ts';
import { PersonPending, TeamPending } from './skeleton.tsx';

const TeamPage = lazyPage(() => import('./pages.tsx'), 'TeamPage');
const PersonPage = lazyPage(() => import('./pages.tsx'), 'PersonPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const teamRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/team',
  staticData: { title: TEAM.title },
  // The quarter is in the address, so a view can be bookmarked and Back returns to the one before. It is the only key that changes what is
  // read: the filter (`show`) only narrows the table, and the open person (`person`) opens a drawer, so neither reads the team again.
  validateSearch: teamSearch,
  loaderDeps: ({ search }) => ({ period: search.period }),
  // Read on every arrival, and a return to the page waits for it as a first visit does (11 §11.4 rule 4).
  loader: { handler: ({ context, deps }) => loadTeam(context.queryClient, context.api, deps.period), staleReloadMode: 'blocking' },
  pendingComponent: TeamPending,
  component: TeamPage,
});

const personRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/team/$personId',
  staticData: { title: TEAM.title },
  validateSearch: personSearch,
  loaderDeps: ({ search }) => ({ period: search.period }),
  loader: { handler: ({ context, params, deps }) => loadTeamPerson(context.queryClient, context.api, params.personId, deps.period), staleReloadMode: 'blocking' },
  pendingComponent: PersonPending,
  component: PersonPage,
});

/** My team: the people below a manager, as a dashboard and one page for each (docs/dev/workspace-ui.md). */
export const teamArea = {
  // the navigation item's id (contracts' NAV_ITEMS), which the prefetch matches areas by
  id: 'my_team',
  routes: [teamRoute, personRoute],
  prefetch: TeamPage.preload,
} as const satisfies Area;
