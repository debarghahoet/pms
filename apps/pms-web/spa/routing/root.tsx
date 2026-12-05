import type { QueryClient } from '@tanstack/react-query';
import { Outlet, createRootRouteWithContext } from '@tanstack/react-router';
import { NotFoundPage } from './outcomes.tsx';

/** What every route's loader receives: loaders read through the query client (11 §11.4 rule 5, §11.19). */
export interface RouterContext {
  queryClient: QueryClient;
}

/** The root of every route. An unknown path renders the not-found page in its place (UX-16). */
export const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  notFoundComponent: NotFoundPage,
});

// TODO(AG-10, WI-LL-21 step 2): AppShell (CMP-64) replaces this: skip link, header, RoleNav, the notice bar
// and the session bootstrap, once AG-01 marks WI-LL-21 reconciled (14 §5).
function RootLayout() {
  return (
    <main id="main">
      <Outlet />
    </main>
  );
}
