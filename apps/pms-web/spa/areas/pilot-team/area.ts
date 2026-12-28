import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { PILOT_TEAM } from './copy.ts';
import { kpisSearch } from '../kpis/model.ts';
import { loadPersonKpis, loadTeam, personTeamQuery } from './queries.ts';
import { PilotTeamPending, PilotTeamPersonPending } from './skeleton.tsx';

const PilotTeamPage = lazyPage(() => import('./pages.tsx'), 'PilotTeamPage');
const PilotTeamPersonPage = lazyPage(() => import('./pages.tsx'), 'PilotTeamPersonPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const teamRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/team',
  staticData: { title: PILOT_TEAM.title },
  loader: { handler: ({ context }) => loadTeam(context.queryClient, context.api), staleReloadMode: 'blocking' },
  pendingComponent: PilotTeamPending,
  component: PilotTeamPage,
});

const personRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/team/$personId',
  staticData: { title: PILOT_TEAM.title },
  // the KPI, its edit form and the assign form are in the address
  validateSearch: kpisSearch,
  // their own team (API-414) is read with the page, so "Their team" and the way back are whole at the first paint; a failure there
  // leaves the KPIs as they are and the card says so
  loader: {
    handler: async ({ context, params }) => {
      const [kpis] = await Promise.all([
        loadPersonKpis(context.queryClient, context.api, params.personId),
        context.queryClient.prefetchQuery(personTeamQuery(context.api, params.personId)),
      ]);
      return kpis;
    },
    staleReloadMode: 'blocking',
  },
  pendingComponent: PilotTeamPersonPending,
  component: PilotTeamPersonPage,
});

/**
 * My team in the pilot: a manager's direct reports and their KPIs. It has the full product's My team paths (`/team`,
 * `/team/$personId`), and only one of the two is ever in a router (router.tsx). The id is the pilot navigation's (routing/nav.ts).
 */
export const pilotTeamArea = {
  id: 'my_team',
  routes: [teamRoute, personRoute],
  prefetch: PilotTeamPage.preload,
} as const satisfies Area;
