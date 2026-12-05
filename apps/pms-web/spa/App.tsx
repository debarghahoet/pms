import { LiveAnnouncer } from '@pms/ui';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { RouterProvider, type AnyRouter } from '@tanstack/react-router';
import { I18nProvider, RouterProvider as AriaRouterProvider } from 'react-aria-components';
import { APP_LOCALE } from './locales.ts';

export interface AppProps {
  router: AnyRouter;
  queryClient: QueryClient;
}

/**
 * The providers, each mounted once (08 §2.6): the locale for React Aria, client-side navigation for React
 * Aria's links and menu items, the query client, the router, and the live regions every announcement uses
 * (CMP-19).
 */
export function App({ router, queryClient }: AppProps) {
  return (
    <I18nProvider locale={APP_LOCALE}>
      <AriaRouterProvider navigate={(href) => void router.navigate({ href })}>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
          <LiveAnnouncer />
        </QueryClientProvider>
      </AriaRouterProvider>
    </I18nProvider>
  );
}
