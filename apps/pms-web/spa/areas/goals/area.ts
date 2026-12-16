import { createRoute, redirect } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { GOALS } from './copy.ts';
import { canApprove, goalsSearch } from './model.ts';
import { loadGoals } from './queries.ts';
import { GoalsPending } from './skeleton.tsx';

const GoalsPage = lazyPage(() => import('./pages.tsx'), 'GoalsPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const goalsRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/goals',
  staticData: { title: GOALS.title },
  validateSearch: goalsSearch,
  // Team is for people who approve goals; an address that asks for it from anyone else goes to the first view they have (My goals), with the rest of the address kept
  beforeLoad: ({ context, search }) => {
    if (search.view === 'team' && !canApprove(context.session.capabilities)) throw redirect({ to: '/goals', search: { ...search, view: undefined }, replace: true });
  },
  // The tab, the quarter and the status change what is read. The open goal and the new-goal drawer (`objective`, `new`,
  // `parent`) do not, so opening either leaves the list as it is.
  loaderDeps: ({ search }) => ({ view: search.view ?? 'mine', period: search.period, status: search.status }),
  // an address that names a goal reads it with the page (not a loader dependency: opening a goal from the list reads nothing again)
  loader: {
    handler: ({ context, deps, location }) => {
      const { objective } = goalsSearch(location.search as Record<string, unknown>);
      return loadGoals(context.queryClient, context.api, deps, canApprove(context.session.capabilities), objective);
    },
    staleReloadMode: 'blocking',
  },
  pendingComponent: GoalsPending,
  component: GoalsPage,
});

/** Goals: objectives and key results as lists and as a hierarchy, with a goal's details in a drawer (docs/dev/workspace-ui.md). */
export const goalsArea = {
  id: 'goals',
  routes: [goalsRoute],
  prefetch: GoalsPage.preload,
} as const satisfies Area;
