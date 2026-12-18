import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { KPIS } from './copy.ts';
import { KpisPending } from './skeleton.tsx';

const KpisPage = lazyPage(() => import('./pages.tsx'), 'KpisPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const kpisRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/kpis',
  staticData: { title: KPIS.title },
  pendingComponent: KpisPending,
  component: KpisPage,
});

/** My KPIs: a person's KPIs, and each month's note and rating (the pilot's home). The id is the pilot navigation's (routing/nav.ts). */
export const kpisArea = {
  id: 'my_kpis',
  routes: [kpisRoute],
  prefetch: KpisPage.preload,
} as const satisfies Area;
