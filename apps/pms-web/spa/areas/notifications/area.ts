import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { NOTIFICATIONS } from './copy.ts';
import { notificationsSearch } from './model.ts';
import { loadNotifications } from './queries.ts';
import { NotificationsPending } from './skeleton.tsx';

const NotificationsPage = lazyPage(() => import('./pages.tsx'), 'NotificationsPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const notificationsRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/notifications',
  staticData: { title: NOTIFICATIONS.title },
  validateSearch: notificationsSearch,
  // no loaderDeps: the switch between Unread and All only filters what the one read holds, and must not read the page again
  loader: { handler: ({ context }) => loadNotifications(context.queryClient, context.api), staleReloadMode: 'blocking' },
  pendingComponent: NotificationsPending,
  component: NotificationsPage,
});

/** Notifications: the inbox (P12). The id is the pilot navigation's (routing/nav.ts). The bell in the top bar leads here. */
export const notificationsArea = {
  id: 'notifications',
  routes: [notificationsRoute],
  prefetch: NotificationsPage.preload,
} as const satisfies Area;
