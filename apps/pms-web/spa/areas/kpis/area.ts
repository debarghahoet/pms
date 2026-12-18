import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { KPIS } from './copy.ts';
import { loadMyKpis } from '../../shared/pilotKpis.ts';
import { loadMine } from '../self-feedback/queries.ts';
import { kpisSearch } from './model.ts';
import { KpisPending } from './skeleton.tsx';

const KpisPage = lazyPage(() => import('./pages.tsx'), 'KpisPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const kpisRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/kpis',
  staticData: { title: KPIS.title },
  // the KPI, its edit form and the add form are in the address, so any of them can be shared and Back closes it
  validateSearch: kpisSearch,
  // The self feedback banner's read comes with the page, so a request that is open is on the screen at the first paint and moves nothing.
  loader: {
    handler: async ({ context }) => {
      const [kpis] = await Promise.all([loadMyKpis(context.queryClient, context.api), loadMine(context.queryClient, context.api)]);
      return kpis;
    },
    staleReloadMode: 'blocking',
  },
  pendingComponent: KpisPending,
  component: KpisPage,
});

/** My KPIs: a person's KPIs, and each month's note and rating (the pilot's home). The id is the pilot navigation's (routing/nav.ts). */
export const kpisArea = {
  id: 'my_kpis',
  routes: [kpisRoute],
  prefetch: KpisPage.preload,
} as const satisfies Area;
