// Fixtures and helpers the feedback area's tests share (docs/dev/workspace-ui.md, "Testing with the fake"): synthetic
// people named by role, one overview, one request's detail, and the fake Worker's answers for the area's reads.
import {
  WS_FEEDBACK_ENDPOINTS,
  WS_ORG_ENDPOINTS,
  type WsFeedbackDetail,
  type WsFeedbackOverview,
} from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, vi } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { type FakeWorker, SESSION, fakeId, on, wsPerson } from '../../testing/fakeWorker.ts';

/**
 * The hooks every feedback test file has: the area's chunks are imported before the first test (so a
 * slow first import never times one out), fake timers that still advance, the live announcer, and a clean page after.
 */
export function useFeedbackTestSetup(): void {
  beforeAll(async () => {
    await Promise.all([
      import('./list/FeedbackPage.tsx'),
      import('./list/Overlays.tsx'),
      import('./detail/RequestDrawer.tsx'),
      import('./compose/NewRequestDrawer.tsx'),
      import('./compose/GiveDrawer.tsx'),
      import('./respond/RespondDrawer.tsx'),
      import('./results/ResultsPage.tsx'),
      import('./settings/SettingsPage.tsx'),
    ]);
  });
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mountAnnouncer();
  });
  afterEach(() => {
    cleanup();
    toast.clear();
    unmountAnnouncer();
    document.title = '';
    vi.useRealTimers();
  });
}

export const ME = wsPerson(1, SESSION.person.displayName);
export const REPORT = wsPerson(2, 'Report A1');
export const PEER_1 = wsPerson(3, 'Peer P1');
export const PEER_2 = wsPerson(4, 'Peer P2');
export const MANAGER = wsPerson(5, 'Manager A');
export const PEOPLE = [ME, REPORT, PEER_1, PEER_2, MANAGER];
export const FAR = '2099-01-31';
export const NOW_ISH = '2026-12-09T05:30:00.000Z';
export const REQ = { give: fakeId(101), about: fakeId(102), requested: fakeId(103), given: fakeId(104) };

export const QUESTIONS = [
  { id: 'delivers', kind: 'rating' as const, text: 'Delivers what they commit to.', required: true },
  { id: 'keep_doing', kind: 'text' as const, text: 'What should they keep doing?', required: true },
  { id: 'do_differently', kind: 'text' as const, text: 'What could they do differently?', required: false },
];

export const OVERVIEW: WsFeedbackOverview = {
  toGive: [{ requestId: REQ.give, title: 'Feedback for Report A1', subject: REPORT, relationship: 'peer', state: 'pending', requestState: 'open', dueOn: FAR, anonymity: 'anonymous', questionCount: 3, footer: { kind: 'request', state: 'open', view: 'none', canClose: false, canRelease: false, mine: 'pending' } }],
  aboutMe: [
    { id: REQ.about, kind: 'request', title: 'Feedback for you', state: 'released', dueOn: FAR, anonymity: 'anonymous', requestedBy: MANAGER, releasedAt: NOW_ISH, footer: { kind: 'request', state: 'released', view: 'summary', canClose: false, canRelease: false, mine: null } },
    { id: fakeId(105), kind: 'given', title: 'Feedback given', state: 'released', dueOn: null, anonymity: 'named', requestedBy: PEER_1, releasedAt: NOW_ISH, footer: { kind: 'given', state: 'released', view: 'summary', canClose: false, canRelease: false, mine: null } },
  ],
  requested: [
    { id: REQ.requested, kind: 'request', title: 'Feedback for Report A1', subject: REPORT, requestedBy: ME, state: 'open', dueOn: FAR, anonymity: 'anonymous', invited: 5, submitted: 2, declined: 1, releasedAt: null, footer: { kind: 'request', state: 'open', view: 'full', canClose: true, canRelease: true, mine: null } },
    { id: fakeId(106), kind: 'request', title: 'Feedback for Peer P1', subject: PEER_1, requestedBy: ME, state: 'released', dueOn: FAR, anonymity: 'named', invited: 3, submitted: 3, declined: 0, releasedAt: NOW_ISH, footer: { kind: 'request', state: 'released', view: 'full', canClose: false, canRelease: false, mine: null } },
  ],
  given: [{ id: REQ.given, subject: PEER_2, sharedWithManager: true, givenAt: NOW_ISH, footer: { kind: 'given', state: 'released', view: 'none', canClose: false, canRelease: false, mine: null } }],
};
export const EMPTY: WsFeedbackOverview = { toGive: [], aboutMe: [], requested: [], given: [] };

export const DETAIL: WsFeedbackDetail = {
  id: REQ.give,
  kind: 'request',
  title: 'Feedback for Report A1',
  state: 'open',
  dueOn: FAR,
  anonymity: 'anonymous',
  releasedAt: null,
  createdAt: NOW_ISH,
  subject: REPORT,
  requestedBy: MANAGER,
  questions: QUESTIONS,
  sharedWithManager: false,
  isSubject: false,
  view: 'none',
  canClose: false,
  canRelease: false,
  progress: null,
  reviewers: [],
  mine: { relationship: 'peer', state: 'pending', answers: [], declineReason: null, submittedAt: null, withheld: false },
};

export const overview = (answer: () => WsFeedbackOverview | Response | Promise<WsFeedbackOverview>) => on(WS_FEEDBACK_ENDPOINTS['API-260'], answer);
export const detail = (answer: (id: string) => WsFeedbackDetail | Response) => on(WS_FEEDBACK_ENDPOINTS['API-262'], ({ params }) => answer(params.id));
export const directory = () => on(WS_ORG_ENDPOINTS['API-341'], ({ query }) => ({ items: PEOPLE.filter((person) => (query.q ?? '') === '' || person.displayName.toLowerCase().startsWith((query.q ?? '').toLowerCase())) }));
export const press = (name: string | RegExp) => act(() => fireEvent.click(screen.getByRole('button', { name })));
export const posts = (worker: FakeWorker, path: string) => worker.requests.filter((request) => request.init.method === 'POST' && request.url.split('?')[0] === path);

export async function openFeedback(worker: FakeWorker, path = '/feedback') {
  const app = await openApp(path, worker);
  await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
  return app;
}

