import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { TARGETS } from './copy.ts';
import { targetsSearch } from './model.ts';
import { loadTargets } from './queries.ts';
import { TargetsPending } from './skeleton.tsx';

const TargetsPage = lazyPage(() => import('./pages.tsx'), 'TargetsPage');

/** The team view is for people who manage someone, and for admins: the session says which (`workspace.manager`, `workspace.admin`). */
const seesTeam = (capabilities: readonly string[]): boolean => capabilities.includes('workspace.manager') || capabilities.includes('workspace.admin');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const targetsRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/targets',
  staticData: { title: TARGETS.title },
  validateSearch: targetsSearch,
  // The view, the scope and the department change what is read; the drawer (`target`, `do`) and the status filter do not,
  // so opening a target leaves the list as it is.
  loaderDeps: ({ search }) => ({ view: search.view, scope: search.scope, dept: search.dept }),
  loader: {
    handler: ({ context, deps }) =>
      loadTargets(context.queryClient, context.api, {
        view: deps.view === 'team' && seesTeam(context.session.capabilities) ? 'team' : 'mine',
        scope: deps.scope ?? 'current',
        dept: deps.dept,
      }),
    staleReloadMode: 'blocking',
  },
  pendingComponent: TargetsPending,
  component: TargetsPage,
});

/** Targets: quantitative targets and progress against them (docs/dev/workspace-ui.md). */
export const targetsArea = {
  id: 'targets',
  routes: [targetsRoute],
  prefetch: TargetsPage.preload,
} as const satisfies Area;
