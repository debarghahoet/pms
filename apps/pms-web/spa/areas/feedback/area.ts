import { createRoute, redirect } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { type FeedbackTab, parseStatus, parseTab, type RequestStatus } from './common/search.ts';
import { FEEDBACK } from './copy.ts';
import { loadOverview, loadResults, loadSettings } from './queries.ts';
import { FeedbackPending, ResultsPending, SettingsPending } from './skeleton.tsx';

// A chunk for each screen (D80): the lists and their overlays (the response form is one of them), the results with their charts, and
// the admin's question settings are each fetched only when the person goes there.
const FeedbackPage = lazyPage(() => import('./list/FeedbackPage.tsx'), 'FeedbackPage');
const ResultsPage = lazyPage(() => import('./results/ResultsPage.tsx'), 'ResultsPage');
const SettingsPage = lazyPage(() => import('./settings/SettingsPage.tsx'), 'SettingsPage');

export type FeedbackSearch = {
  tab?: FeedbackTab | undefined;
  request?: string | undefined;
  new?: 'request' | 'feedback' | undefined;
  status?: RequestStatus | undefined;
  /** The request the response drawer answers. */
  respond?: string | undefined;
};

/** Every key is returned, set or undefined (exactOptionalPropertyTypes): a refused value never reaches the page. */
function feedbackSearch(search: Record<string, unknown>): FeedbackSearch {
  return {
    tab: parseTab(search.tab),
    request: typeof search.request === 'string' && search.request !== '' ? search.request : undefined,
    new: search.new === 'request' || search.new === 'feedback' ? search.new : undefined,
    status: parseStatus(search.status),
    respond: typeof search.respond === 'string' && search.respond !== '' ? search.respond : undefined,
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

/**
 * The old response page's address, kept for bookmarks and links: answering is a drawer over the To give tab
 * (`/feedback?tab=give&respond=<request id>`), so the address goes there, in the place of its own history entry.
 */
const respondRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/feedback/respond/$id',
  staticData: { title: FEEDBACK.respond.titleLoading },
  beforeLoad: ({ params }) => {
    throw redirect({ to: '/feedback', search: { tab: 'give', respond: params.id }, replace: true });
  },
});

const resultsRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/feedback/results/$id',
  staticData: { title: FEEDBACK.results.titleLoading },
  loader: { handler: ({ context, params }) => loadResults(context.queryClient, context.api, params.id), staleReloadMode: 'blocking' },
  pendingComponent: ResultsPending,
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
  pendingComponent: SettingsPending,
  component: SettingsPage,
});

/** Feedback: 360 requests, responses, results and the default questions (docs/dev/workspace-ui.md). */
export const feedbackArea = {
  id: 'feedback',
  routes: [feedbackRoute, respondRoute, resultsRoute, settingsRoute],
  prefetch: FeedbackPage.preload,
} as const satisfies Area;
