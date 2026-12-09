import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { FEEDBACK } from './copy.ts';
import { loadDetail, loadOverview, loadResults, loadSettings } from './queries.ts';
import { FeedbackPending } from './skeleton.tsx';
import { PagePending } from './skeletons.tsx';

// One chunk for every page of the area (D80).
const FeedbackPage = lazyPage(() => import('./pages.tsx'), 'FeedbackPage');
const RespondPage = lazyPage(() => import('./pages.tsx'), 'RespondPage');
const ResultsPage = lazyPage(() => import('./pages.tsx'), 'ResultsPage');
const SettingsPage = lazyPage(() => import('./pages.tsx'), 'SettingsPage');

export type FeedbackSearch = {
  tab?: 'give' | 'about' | 'requested' | 'given' | undefined;
  request?: string | undefined;
  new?: 'request' | 'feedback' | undefined;
  status?: 'open' | 'closed' | 'released' | undefined;
};

/** Every key is returned, set or undefined (exactOptionalPropertyTypes): a refused value never reaches the page. */
function feedbackSearch(search: Record<string, unknown>): FeedbackSearch {
  return {
    tab: search.tab === 'give' || search.tab === 'about' || search.tab === 'requested' || search.tab === 'given' ? search.tab : undefined,
    request: typeof search.request === 'string' && search.request !== '' ? search.request : undefined,
    new: search.new === 'request' || search.new === 'feedback' ? search.new : undefined,
    status: search.status === 'open' || search.status === 'closed' || search.status === 'released' ? search.status : undefined,
  };
}

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const feedbackRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/feedback',
  staticData: { title: FEEDBACK.title },
  validateSearch: feedbackSearch,
  // no loaderDeps: a tab, a filter or an overlay changes only the query string and must not read the lists again
  loader: { handler: ({ context }) => loadOverview(context.queryClient, context.api), staleReloadMode: 'blocking' },
  pendingComponent: FeedbackPending,
  component: FeedbackPage,
});

const respondRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/feedback/respond/$id',
  staticData: { title: FEEDBACK.respond.titleLoading },
  loader: { handler: ({ context, params }) => loadDetail(context.queryClient, context.api, params.id), staleReloadMode: 'blocking' },
  pendingComponent: () => PagePending({ title: FEEDBACK.respond.titleLoading, width: 'measure' }),
  component: RespondPage,
});

const resultsRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/feedback/results/$id',
  staticData: { title: FEEDBACK.results.titleLoading },
  loader: { handler: ({ context, params }) => loadResults(context.queryClient, context.api, params.id), staleReloadMode: 'blocking' },
  pendingComponent: () => PagePending({ title: FEEDBACK.results.titleLoading, width: 'wide' }),
  component: ResultsPage,
});

const settingsRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/feedback/settings',
  staticData: { title: FEEDBACK.settings.title },
  loader: {
    handler: ({ context }) => loadSettings(context.queryClient, context.api, context.session.capabilities.includes('workspace.admin')),
    staleReloadMode: 'blocking',
  },
  pendingComponent: () => PagePending({ title: FEEDBACK.settings.title, width: 'measure' }),
  component: SettingsPage,
});

/** Feedback: 360 requests, responses, results and the default questions (docs/dev/workspace-ui.md). */
export const feedbackArea = {
  id: 'feedback',
  routes: [feedbackRoute, respondRoute, resultsRoute, settingsRoute],
  prefetch: FeedbackPage.preload,
} as const satisfies Area;
