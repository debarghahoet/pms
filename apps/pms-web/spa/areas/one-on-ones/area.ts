import { createRoute } from '@tanstack/react-router';
import type { Area } from '../../routing/area.ts';
import { lazyPage } from '../../routing/lazyPage.ts';
import { signedInLayout } from '../../routing/shell.tsx';
import { ONE_ON_ONES } from './copy.ts';
import { meetingSearch, oneOnOnesSearch } from './model.ts';
import { loadList, loadMeeting } from './queries.ts';
import { MeetingPending, OneOnOnesPending } from './skeleton.tsx';

const OneOnOnesPage = lazyPage(() => import('./pages.tsx'), 'OneOnOnesPage');
const MeetingPage = lazyPage(() => import('./pages.tsx'), 'MeetingPage');

// Each route is its own const: created inside `satisfies Area`, it would take AnyRoute as its contextual type and
// lose its own (TanStack Router infers its generics from it), turning every route's type in the tree into `any`.
const oneOnOnesRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/one-on-ones',
  staticData: { title: ONE_ON_ONES.title },
  validateSearch: oneOnOnesSearch,
  // The tab and its filters change what is read; the schedule dialog (`schedule`) does not, so opening it leaves the list as it is.
  loaderDeps: ({ search }) => ({ tab: search.tab, owner: search.owner, state: search.state, when: search.when }),
  loader: {
    handler: ({ context, deps }) =>
      loadList(context.queryClient, context.api, {
        // the tab of everyone's meetings is an administrator's
        tab: deps.tab === 'everyone' && !context.session.capabilities.includes('workspace.admin') ? 'upcoming' : (deps.tab ?? 'upcoming'),
        owner: deps.owner ?? 'me',
        state: deps.state ?? 'open',
        when: deps.when ?? 'upcoming',
      }),
    staleReloadMode: 'blocking',
  },
  pendingComponent: OneOnOnesPending,
  component: OneOnOnesPage,
});

const meetingRoute = createRoute({
  getParentRoute: () => signedInLayout,
  path: '/one-on-ones/meetings/$id',
  staticData: { title: ONE_ON_ONES.meeting.title },
  validateSearch: meetingSearch,
  // no loaderDeps for `do`: opening a dialog must not read the meeting again
  loader: { handler: ({ context, params }) => loadMeeting(context.queryClient, context.api, params.id), staleReloadMode: 'blocking' },
  pendingComponent: MeetingPending,
  component: MeetingPage,
});

/** One-on-ones: meetings between two people, with agendas, notes and action items (docs/dev/workspace-ui.md). */
export const oneOnOnesArea = {
  // the navigation item's id (contracts' NAV_ITEMS), which the prefetch matches areas by; the path keeps its hyphens
  id: 'one_on_ones',
  routes: [oneOnOnesRoute, meetingRoute],
  prefetch: OneOnOnesPage.preload,
} as const satisfies Area;
