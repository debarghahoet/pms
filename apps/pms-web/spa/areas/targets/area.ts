import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { TARGETS } from './copy.ts';

const TargetsPage = lazyPage(() => import('./pages.tsx'), 'TargetsPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const targetsRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/targets',
  staticData: { title: TARGETS.title },
  component: TargetsPage,
});

/** Targets: quantitative targets and progress against them. A stub: its module adds its routes here (docs/dev/workspace-ui.md). */
export const targetsArea = {
  id: 'targets',
  routes: [targetsRoute],
  prefetch: TargetsPage.preload,
} as const satisfies Area;
