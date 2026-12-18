import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { PILOT_TEAM } from './copy.ts';
import { PilotTeamPending, PilotTeamPersonPending } from './skeleton.tsx';

const PilotTeamPage = lazyPage(() => import('./pages.tsx'), 'PilotTeamPage');
const PilotTeamPersonPage = lazyPage(() => import('./pages.tsx'), 'PilotTeamPersonPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const teamRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/team',
  staticData: { title: PILOT_TEAM.title },
  pendingComponent: PilotTeamPending,
  component: PilotTeamPage,
});

const personRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/team/$personId',
  staticData: { title: PILOT_TEAM.title },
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
