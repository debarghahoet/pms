// @vitest-environment happy-dom
// The feedback area on the fake Worker (docs/dev/workspace-ui.md): the main page loaded, empty, failed and in its
// skeleton, a request's drawer, the two writes a person makes most (a new request, an answer), and the results a
// subject reads with a small group withheld. Synthetic people, named by role.
import {
  WS_FEEDBACK_ENDPOINTS,
  WS_ORG_ENDPOINTS,
  type WsFeedbackDetail,
  type WsFeedbackOverview,
  type WsFeedbackResults,
} from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAGE_STATES } from '../../shared/copy.ts';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { type FakeWorker, SESSION, apiError, fakeId, on, signedIn, wsPerson } from '../../testing/fakeWorker.ts';
import { FEEDBACK } from './copy.ts';

beforeAll(async () => {
  await Promise.all([import('./pages.tsx'), import('../home/pages.tsx')]);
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

const ME = wsPerson(1, SESSION.person.displayName);
const REPORT = wsPerson(2, 'Report A1');
const PEER_1 = wsPerson(3, 'Peer P1');
const PEER_2 = wsPerson(4, 'Peer P2');
const MANAGER = wsPerson(5, 'Manager A');
const PEOPLE = [ME, REPORT, PEER_1, PEER_2, MANAGER];
const FAR = '2099-01-31';
const NOW_ISH = '2026-12-09T05:30:00.000Z';
const REQ = { give: fakeId(101), about: fakeId(102), requested: fakeId(103), given: fakeId(104) };

const QUESTIONS = [
  { id: 'delivers', kind: 'rating' as const, text: 'Delivers what they commit to.', required: true },
  { id: 'keep_doing', kind: 'text' as const, text: 'What should they keep doing?', required: true },
  { id: 'do_differently', kind: 'text' as const, text: 'What could they do differently?', required: false },
];

const OVERVIEW: WsFeedbackOverview = {
  toGive: [{ requestId: REQ.give, title: 'Feedback for Report A1', subject: REPORT, relationship: 'peer', state: 'pending', requestState: 'open', dueOn: FAR, anonymity: 'anonymous' }],
  aboutMe: [
    { id: REQ.about, kind: 'request', title: 'Feedback for you', state: 'released', dueOn: FAR, anonymity: 'anonymous', requestedBy: MANAGER, releasedAt: NOW_ISH },
    { id: fakeId(105), kind: 'given', title: 'Feedback given', state: 'released', dueOn: null, anonymity: 'named', requestedBy: PEER_1, releasedAt: NOW_ISH },
  ],
  requested: [
    { id: REQ.requested, kind: 'request', title: 'Feedback for Report A1', subject: REPORT, requestedBy: ME, state: 'open', dueOn: FAR, anonymity: 'anonymous', invited: 5, submitted: 2, declined: 1, releasedAt: null },
    { id: fakeId(106), kind: 'request', title: 'Feedback for Peer P1', subject: PEER_1, requestedBy: ME, state: 'released', dueOn: FAR, anonymity: 'named', invited: 3, submitted: 3, declined: 0, releasedAt: NOW_ISH },
  ],
  given: [{ id: REQ.given, subject: PEER_2, sharedWithManager: true, givenAt: NOW_ISH }],
};
const EMPTY: WsFeedbackOverview = { toGive: [], aboutMe: [], requested: [], given: [] };

const DETAIL: WsFeedbackDetail = {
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

const overview = (answer: () => WsFeedbackOverview | Response | Promise<WsFeedbackOverview>) => on(WS_FEEDBACK_ENDPOINTS['API-260'], answer);
const detail = (answer: (id: string) => WsFeedbackDetail | Response) => on(WS_FEEDBACK_ENDPOINTS['API-262'], ({ params }) => answer(params.id));
const directory = () => on(WS_ORG_ENDPOINTS['API-341'], ({ query }) => ({ items: PEOPLE.filter((person) => (query.q ?? '') === '' || person.displayName.toLowerCase().startsWith((query.q ?? '').toLowerCase())) }));
const press = (name: string | RegExp) => act(() => fireEvent.click(screen.getByRole('button', { name })));
const posts = (worker: FakeWorker, path: string) => worker.requests.filter((request) => request.init.method === 'POST' && request.url.split('?')[0] === path);

async function openFeedback(worker: FakeWorker, path = '/feedback') {
  const app = await openApp(path, worker);
  await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
  return app;
}

describe('Feedback: the data', () => {
  it('leads with the figures, then the tabs with their counts and the first list, with the tour landmarks', async () => {
    await openFeedback(signedIn({ capabilities: ['workspace.manager'] }, overview(() => OVERVIEW)));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(FEEDBACK.title);
    expect(document.title).toBe('Feedback · PMS');
    const tiles = [...document.querySelectorAll('[data-component="stat-tile"]')].map((tile) => tile.getAttribute('aria-labelledby'));
    expect(tiles).toHaveLength(4); // a manager sees the in-progress figure too
    expect(screen.getByText(FEEDBACK.tiles.dueSoon(0))).toBeTruthy();
        // each figure opens what it counts, and the in-progress figure says how many of those asked have answered
    const strip = within(screen.getByRole('main'));
    expect(strip.getByRole('link', { name: FEEDBACK.tiles.openGive }).getAttribute('href')).toBe('/feedback?tab=give');
    expect(strip.getByRole('link', { name: FEEDBACK.tiles.openAbout }).getAttribute('href')).toBe('/feedback?tab=about');
    expect(strip.getByRole('link', { name: FEEDBACK.tiles.openRequested }).getAttribute('href')).toBe('/feedback?tab=requested&status=open');
    expect(screen.getByRole('group', { name: FEEDBACK.tiles.requested }).textContent).toMatch(/\d+ of \d+ responses? in/);

    const tabs = within(screen.getByRole('tablist', { name: FEEDBACK.tabs.label })).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['To give1', 'About me2', 'Requested2', 'Given1']);
    const table = screen.getByRole('table', { name: FEEDBACK.table.give });
    expect(within(table).getByText('Report A1')).toBeTruthy();
    expect(within(table).getByText(FEEDBACK.relationship.peer)).toBeTruthy();
    expect(within(table).getByText(FEEDBACK.status.reviewer.pending)).toBeTruthy();
    expect(within(table).getByRole('link', { name: FEEDBACK.table.answer }).getAttribute('href')).toBe(`/feedback/respond/${REQ.give}`);

    for (const landmark of ['feedback.primary', 'feedback.views', 'feedback.list']) expect(document.querySelector(`[data-tour="${landmark}"]`), landmark).not.toBeNull();
    expect(screen.getByRole('button', { name: FEEDBACK.actions.newRequest }).getAttribute('data-tour')).toBe('feedback.primary');
  });

  it('makes each tab a link to its own address, so a tab can be shared and Back returns to the one before', async () => {
    await openFeedback(signedIn({ capabilities: ['workspace.manager'] }, overview(() => OVERVIEW)));
    const hrefs = screen.getAllByRole('tab').map((tab) => tab.getAttribute('href'));
    expect(hrefs).toEqual(['/feedback?tab=give', '/feedback?tab=about', '/feedback?tab=requested', '/feedback?tab=given']);
    cleanup();
    await openFeedback(signedIn({}, overview(() => OVERVIEW)), '/feedback?tab=about');
    const table = await screen.findByRole('table', { name: FEEDBACK.table.about });
    expect(within(table).getByText(FEEDBACK.status.kind.given)).toBeTruthy();
    expect(screen.getByRole('tab', { name: /About me/ }).getAttribute('aria-selected')).toBe('true');
  });

  it('keeps the tab and the status filter in the address, and hides Requested from people who manage nobody', async () => {
    const { router } = await openFeedback(signedIn({ capabilities: ['workspace.manager'] }, overview(() => OVERVIEW)), '/feedback?tab=requested&status=released');
    const table = screen.getByRole('table', { name: FEEDBACK.table.requested });
    expect(within(table).getAllByRole('row')).toHaveLength(2); // the header and the one released request
    expect(within(table).getByText('Peer P1')).toBeTruthy();
    expect(router.state.location.search).toMatchObject({ tab: 'requested', status: 'released' });
    cleanup();
    await openFeedback(signedIn({}, overview(() => OVERVIEW)), '/feedback?tab=requested');
    expect(screen.queryByRole('tab', { name: /Requested/ })).toBeNull();
    expect(screen.getByRole('table', { name: FEEDBACK.table.give })).toBeTruthy(); // falls back to the first tab
  });
});

describe('Feedback: the empty state', () => {
  it('gives every tab one action: To give offers Give feedback, which opens its drawer', async () => {
    const worker = signedIn({}, overview(() => EMPTY));
    const { router } = await openFeedback(worker);
    expect(screen.getByRole('heading', { level: 3, name: FEEDBACK.empty.give.title })).toBeTruthy();
    expect(screen.getByText(FEEDBACK.tiles.overdueNone)).toBeTruthy();
    for (const landmark of ['feedback.primary', 'feedback.views', 'feedback.list']) expect(document.querySelector(`[data-tour="${landmark}"]`), landmark).not.toBeNull();
    const panel = screen.getByRole('tabpanel');
    await act(() => fireEvent.click(within(panel).getByRole('button', { name: FEEDBACK.empty.give.action })));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ new: 'feedback' }));
    expect(await screen.findByRole('dialog', { name: FEEDBACK.give.title })).toBeTruthy();
  });

  it('says so in About me, with the action that fills it', async () => {
    await openFeedback(signedIn({}, overview(() => EMPTY)), '/feedback?tab=about');
    expect(screen.getByRole('heading', { level: 3, name: FEEDBACK.empty.about.title })).toBeTruthy();
    expect(within(screen.getByRole('tabpanel')).getByRole('button', { name: FEEDBACK.empty.about.action })).toBeTruthy();
  });
});

describe('Feedback: loading and errors', () => {
  it('shows its skeleton in the page’s own frame after 300 ms, then the lists', async () => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = signedIn({}, overview(() => ready.then(() => OVERVIEW)));
    const { router } = await openApp('/home', worker);
    act(() => {
      void router.navigate({ to: '/feedback' });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]');
    expect(region?.getAttribute('data-skeleton')).toBe('shown');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(FEEDBACK.title);
    expect(screen.getByRole('button', { name: FEEDBACK.actions.newRequest })).toBeTruthy(); // the header is the page's own
    expect(document.querySelectorAll('main [data-component="stat-tile"]')).toHaveLength(3);
    expect(screen.getByRole('table').querySelectorAll('tbody tr')).toHaveLength(5);
    expect(screen.getByRole('table').querySelectorAll('tbody [data-component="skeleton-bar"]').length).toBeGreaterThan(5);
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(250));
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(screen.getAllByText('Report A1').length).toBeGreaterThan(0);
  });

  it.each(['give', 'about', 'requested', 'given'] as const)('draws the %s tab’s own columns while it loads, so the table does not change shape on arrival', async (tab) => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = signedIn({ capabilities: ['workspace.manager'] }, overview(() => ready.then(() => OVERVIEW)));
    const { router } = await openApp('/home', worker);
    act(() => {
      void router.navigate({ to: '/feedback', search: { tab } });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const headers = (): string[] => within(screen.getByRole('table')).getAllByRole('columnheader').map((header) => header.textContent ?? '');
    const waiting = headers();
    const filter = screen.queryByRole('group', { name: FEEDBACK.filter.label });
    expect(filter !== null).toBe(tab === 'requested'); // the filter row is there before the data is
    act(() => answer());
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(headers()).toEqual(waiting);
    expect((screen.queryByRole('group', { name: FEEDBACK.filter.label }) !== null)).toBe(tab === 'requested');
  });

  it('says it has nothing to show when the overview fails, and its button reads again', async () => {
    let up = false;
    const worker = signedIn({}, overview(() => (up ? OVERVIEW : apiError('INTERNAL', 500))));
    await openFeedback(worker);
    expect(screen.getByText(FEEDBACK.failed)).toBeTruthy();
    up = true;
    await press(PAGE_STATES.reload);
    expect(await screen.findByRole('table', { name: FEEDBACK.table.give })).toBeTruthy();
  });
});

describe('Feedback: a request in the drawer', () => {
  it('opens from its address with the facts and the reviewer’s actions, and closes with Back to the list', async () => {
    const worker = signedIn({}, { ...overview(() => OVERVIEW), ...detail(() => DETAIL) });
    const { router } = await openFeedback(worker, `/feedback?request=${REQ.give}`);
    const drawer = await screen.findByRole('dialog', { name: 'Feedback for Report A1' });
    expect(await within(drawer).findByText('Manager A')).toBeTruthy(); // requested by
    expect(within(drawer).getByText(FEEDBACK.relationship.peer)).toBeTruthy();
    expect(within(drawer).getByText(FEEDBACK.drawer.anonymousNote('Report A1'))).toBeTruthy();
    expect(within(drawer).getByRole('button', { name: FEEDBACK.drawer.answer })).toBeTruthy();
    expect(within(drawer).getByRole('button', { name: FEEDBACK.drawer.decline })).toBeTruthy();
    expect(within(drawer).queryByRole('button', { name: FEEDBACK.drawer.close })).toBeNull(); // not theirs to close
    expect(worker.calls.filter((call) => call === 'GET /api/v1/feedback/overview')).toHaveLength(1);
    await act(() => fireEvent.keyDown(drawer, { key: 'Escape' }));
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('request'));
  });

  it('asks for a reason to decline, says when it is too long, and offers no decline once declined', async () => {
    const worker = signedIn({}, { ...overview(() => OVERVIEW), ...detail(() => DETAIL), ...on(WS_FEEDBACK_ENDPOINTS['API-265'], ({ params }) => ({ id: params.id, state: 'declined' as const })) });
    await openFeedback(worker, `/feedback?request=${REQ.give}`);
    const drawer = await screen.findByRole('dialog', { name: 'Feedback for Report A1' });
    const declineButton = await within(drawer).findByRole('button', { name: FEEDBACK.drawer.decline });
    await act(() => fireEvent.click(declineButton));
    const confirm = await screen.findByRole('alertdialog', { name: FEEDBACK.decline.title });
    expect(within(confirm).getByText(FEEDBACK.decline.body)).toBeTruthy();
    const reason = within(confirm).getByRole('textbox', { name: new RegExp(FEEDBACK.decline.reason) });
    act(() => fireEvent.change(reason, { target: { value: 'x'.repeat(501) } }));
    await act(() => fireEvent.click(within(confirm).getByRole('button', { name: FEEDBACK.decline.confirm })));
    expect(within(confirm).getByText(FEEDBACK.decline.reasonTooLong)).toBeTruthy();
    expect(posts(worker, `/api/v1/feedback/requests/${REQ.give}/decline`)).toHaveLength(0);
    act(() => fireEvent.change(reason, { target: { value: 'I have not worked with them' } }));
    await act(() => fireEvent.click(within(confirm).getByRole('button', { name: FEEDBACK.decline.confirm })));
    expect((await screen.findAllByText(FEEDBACK.decline.done)).length).toBeGreaterThan(0);
    expect(posts(worker, `/api/v1/feedback/requests/${REQ.give}/decline`)[0]?.body).toEqual({ reason: 'I have not worked with them' });
    cleanup();

    await openFeedback(signedIn({}, { ...overview(() => OVERVIEW), ...detail(() => ({ ...DETAIL, mine: { ...DETAIL.mine!, state: 'declined', declineReason: 'Busy' } })) }), `/feedback?request=${REQ.give}`);
    const again = await screen.findByRole('dialog', { name: 'Feedback for Report A1' });
    expect(await within(again).findByRole('button', { name: FEEDBACK.drawer.answer })).toBeTruthy();
    expect(within(again).queryByRole('button', { name: FEEDBACK.drawer.decline })).toBeNull();
  });

  it('says so in the drawer when the request is not one the person can see', async () => {
    await openFeedback(signedIn({}, { ...overview(() => OVERVIEW), ...detail(() => apiError('NOT_FOUND', 404)) }), `/feedback?request=${fakeId(999)}`);
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText(FEEDBACK.drawer.missing)).toBeTruthy();
  });

  it('lets a manager close an open request after confirming, and says it was closed', async () => {
    let state: WsFeedbackDetail['state'] = 'open';
    const worker = signedIn(
      { capabilities: ['workspace.manager'] },
      {
        ...overview(() => OVERVIEW),
        ...detail(() => ({ ...DETAIL, id: REQ.requested, state, mine: null, view: 'full', canClose: state === 'open', canRelease: true, progress: { invited: 5, submitted: 2, declined: 1 }, reviewers: [{ person: PEER_1, relationship: 'peer', state: 'submitted', submittedAt: NOW_ISH, declineReason: null }] })),
        ...on(WS_FEEDBACK_ENDPOINTS['API-266'], ({ params }) => {
          state = 'closed';
          return { id: params.id, state: 'closed' as const };
        }),
      },
    );
    await openFeedback(worker, `/feedback?tab=requested&request=${REQ.requested}`);
    const drawer = await screen.findByRole('dialog', { name: 'Feedback for Report A1' });
    expect(await within(drawer).findByText(FEEDBACK.drawer.progressText(2, 5))).toBeTruthy();
    expect(within(drawer).getByText('Peer P1')).toBeTruthy(); // a manager reads reviewers by name
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: FEEDBACK.drawer.close })));
    const confirm = await screen.findByRole('alertdialog', { name: FEEDBACK.confirmClose.title });
    await act(() => fireEvent.click(within(confirm).getByRole('button', { name: FEEDBACK.confirmClose.confirm })));
    expect((await screen.findAllByText(FEEDBACK.confirmClose.done)).length).toBeGreaterThan(0);
    expect(posts(worker, `/api/v1/feedback/requests/${REQ.requested}/close`)).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole('button', { name: FEEDBACK.drawer.close })).toBeNull());
  });
});

describe('Feedback: a new request', () => {
  it('asks for a reviewer first, then sends the request and says who it went to', async () => {
    const worker = signedIn(
      { capabilities: ['workspace.manager'] },
      {
        ...overview(() => OVERVIEW),
        ...directory(),
        ...on(WS_FEEDBACK_ENDPOINTS['API-261'], () => ({ id: fakeId(200) })),
      },
    );
    const { router } = await openFeedback(worker, '/feedback?new=request');
    const drawer = await screen.findByRole('dialog', { name: FEEDBACK.newRequest.title });
    // the subject starts as the signed-in person, and the self assessment is on: one reviewer already
    expect((within(drawer).getByRole('combobox', { name: new RegExp(FEEDBACK.newRequest.about) }) as HTMLInputElement).value).toBe(SESSION.person.displayName);
    await act(() => fireEvent.click(within(drawer).getByRole('checkbox', { name: new RegExp(FEEDBACK.newRequest.includeSelf) })));
    await press(FEEDBACK.newRequest.send);
    expect(await within(drawer).findAllByText(FEEDBACK.newRequest.reviewersRequired)).not.toHaveLength(0);
    expect(posts(worker, '/api/v1/feedback/requests')).toHaveLength(0);

    const reviewer = within(drawer).getByRole('combobox', { name: FEEDBACK.newRequest.addPerson }) as HTMLInputElement;
    act(() => reviewer.focus());
    act(() => fireEvent.change(reviewer, { target: { value: 'Peer P1' } }));
    await waitFor(() => expect(screen.getAllByRole('option', { name: /Peer P1/ })).not.toHaveLength(0), { timeout: 2000 });
    act(() => fireEvent.click(screen.getByRole('option', { name: /Peer P1/ })));
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: FEEDBACK.newRequest.add })));
    expect(within(drawer).getByRole('button', { name: FEEDBACK.newRequest.remove('Peer P1') })).toBeTruthy();

    await press(FEEDBACK.newRequest.send);
    expect((await screen.findAllByText(FEEDBACK.newRequest.sent(1))).length).toBeGreaterThan(0);
    const [sent] = posts(worker, '/api/v1/feedback/requests');
    expect(sent?.body).toMatchObject({
      subjectId: SESSION.person.id,
      reviewers: [{ personId: PEER_1.id, relationship: 'peer' }],
      anonymity: 'anonymous',
    });
    expect((sent?.body as { dueOn: string }).dueOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(sent?.init.headers).toBeTruthy();
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('new'));
  });

  it('adds a person chosen in the picker even when Add reviewer was not pressed', async () => {
    const worker = signedIn({}, { ...overview(() => OVERVIEW), ...directory(), ...on(WS_FEEDBACK_ENDPOINTS['API-261'], () => ({ id: fakeId(201) })) });
    await openFeedback(worker, '/feedback?new=request');
    const drawer = await screen.findByRole('dialog', { name: FEEDBACK.newRequest.title });
    await act(() => fireEvent.click(within(drawer).getByRole('checkbox', { name: new RegExp(FEEDBACK.newRequest.includeSelf) })));
    const reviewer = within(drawer).getByRole('combobox', { name: FEEDBACK.newRequest.addPerson }) as HTMLInputElement;
    act(() => reviewer.focus());
    act(() => fireEvent.change(reviewer, { target: { value: 'Peer P2' } }));
    await waitFor(() => expect(screen.getAllByRole('option', { name: /Peer P2/ })).not.toHaveLength(0), { timeout: 2000 });
    act(() => fireEvent.click(screen.getByRole('option', { name: /Peer P2/ })));
    await press(FEEDBACK.newRequest.send);
    expect((await screen.findAllByText(FEEDBACK.newRequest.sent(1))).length).toBeGreaterThan(0);
    expect(posts(worker, '/api/v1/feedback/requests')[0]?.body).toMatchObject({ reviewers: [{ personId: PEER_2.id, relationship: 'peer' }] });
  });

  it('fixes the subject to the person themselves when they manage nobody, rather than offering everyone', async () => {
    await openFeedback(signedIn({}, { ...overview(() => OVERVIEW), ...directory() }), '/feedback?new=request');
    const drawer = await screen.findByRole('dialog', { name: FEEDBACK.newRequest.title });
    expect(within(drawer).queryByRole('combobox', { name: new RegExp(FEEDBACK.newRequest.about) })).toBeNull();
    const about = within(drawer).getByRole('region', { name: FEEDBACK.newRequest.about });
    expect(about.textContent).toContain(SESSION.person.displayName);
    expect(about.textContent).toContain(FEEDBACK.newRequest.aboutYouHelp);
  });

  it('disables its write actions, with the reason, while an admin views as someone', async () => {
    await openFeedback(
      signedIn(
        { viewingAs: { displayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2099-12-09T05:30:00.000Z' } },
        overview(() => OVERVIEW),
      ),
    );
    for (const name of [FEEDBACK.actions.newRequest, FEEDBACK.actions.give]) expect(screen.getByRole('button', { name }).getAttribute('aria-disabled')).toBe('true');
    expect(within(screen.getByRole('table', { name: FEEDBACK.table.give })).queryByRole('link', { name: FEEDBACK.table.answer })).toBeNull();
  });
});

describe('Feedback: the response form', () => {
  it('asks for what is required, then sends the answers and returns to To give', async () => {
    const worker = signedIn(
      {},
      {
        ...overview(() => OVERVIEW),
        ...detail(() => DETAIL),
        ...on(WS_FEEDBACK_ENDPOINTS['API-264'], ({ params }) => ({ id: params.id, state: 'submitted' as const })),
      },
    );
    const { router } = await openFeedback(worker, `/feedback/respond/${REQ.give}`);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(FEEDBACK.respond.title('Report A1'));
    expect(screen.getByText(FEEDBACK.respond.visibleAnonymous('Report A1'))).toBeTruthy();
    await press(FEEDBACK.respond.submit);
    expect((await screen.findAllByText(FEEDBACK.respond.ratingRequired)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(FEEDBACK.respond.textRequired).length).toBeGreaterThan(0);
    expect(posts(worker, `/api/v1/feedback/requests/${REQ.give}/respond`)).toHaveLength(0);

    const group = screen.getByRole('radiogroup', { name: new RegExp(QUESTIONS[0]?.text ?? '') });
    await act(() => fireEvent.click(within(group).getByRole('radio', { name: '4' })));
    const keep = screen.getByRole('textbox', { name: QUESTIONS[1]?.text ?? '' });
    await act(() => fireEvent.change(keep, { target: { value: 'Keeps shipping on time' } }));
    await press(FEEDBACK.respond.submit);
    expect((await screen.findAllByText(FEEDBACK.respond.submitted)).length).toBeGreaterThan(0);
    const [sent] = posts(worker, `/api/v1/feedback/requests/${REQ.give}/respond`);
    expect(sent?.body).toEqual({
      answers: [
        { questionId: 'delivers', rating: 4, text: null },
        { questionId: 'keep_doing', rating: null, text: 'Keeps shipping on time' },
      ],
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/feedback'));
  });

  it('shows the answers read-only once the request is closed, and nothing at all to someone not asked', async () => {
    const closed = { ...DETAIL, state: 'closed' as const, mine: { ...DETAIL.mine!, state: 'submitted' as const, answers: [{ questionId: 'delivers', rating: 5, text: null }] } };
    await openFeedback(signedIn({}, { ...overview(() => OVERVIEW), ...detail(() => closed) }), `/feedback/respond/${REQ.give}`);
    expect(screen.getByRole('heading', { level: 2, name: FEEDBACK.respond.closed.title })).toBeTruthy();
    expect(screen.getByText(FEEDBACK.results.ratingOf(5))).toBeTruthy();
    expect(screen.queryByRole('button', { name: FEEDBACK.respond.submit })).toBeNull();
    cleanup();
    await openFeedback(signedIn({}, { ...overview(() => OVERVIEW), ...detail(() => ({ ...DETAIL, mine: null })) }), `/feedback/respond/${REQ.give}`);
    expect(screen.getByRole('heading', { level: 2, name: FEEDBACK.respond.notReviewer.title })).toBeTruthy();
  });
});

describe('Feedback: the results a subject reads', () => {
  const SUMMARY: WsFeedbackResults = {
    requestId: REQ.about,
    title: 'Feedback for you',
    kind: 'request',
    state: 'released',
    anonymity: 'anonymous',
    view: 'summary',
    subject: ME,
    questions: QUESTIONS,
    ratings: [
      {
        questionId: 'delivers',
        overall: { average: 4333, count: 3 },
        groups: [
          { relationship: 'self', average: 5000, count: 1, withheld: false },
          { relationship: 'manager', average: null, count: null, withheld: true },
          { relationship: 'peer', average: 4333, count: 3, withheld: false },
        ],
      },
    ],
    withheldGroups: ['manager'],
    comments: [{ questionId: 'keep_doing', relationship: 'peer', text: 'Dependable under pressure', author: null }],
    responses: [],
  };

  it('shows the figures by group, the comments without names, and says which group is withheld', async () => {
    await openFeedback(signedIn({}, { ...overview(() => OVERVIEW), ...on(WS_FEEDBACK_ENDPOINTS['API-263'], () => SUMMARY) }), `/feedback/results/${REQ.about}`);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(FEEDBACK.results.title(SESSION.person.displayName));
    expect(screen.getByText(FEEDBACK.results.withheld('Manager', 3))).toBeTruthy();
    expect(screen.getByText(FEEDBACK.results.chartWithheld)).toBeTruthy();
    expect(screen.getByText(FEEDBACK.results.chartValue('4.3', 3))).toBeTruthy();
    expect(screen.getByText('Dependable under pressure')).toBeTruthy();
    expect(screen.queryByRole('button', { name: FEEDBACK.results.download })).toBeNull(); // only the full view downloads
    expect(screen.queryByText('Peer P1')).toBeNull();
  });

  it('offers the CSV to a reader of every response, and names each reviewer', async () => {
    const full: WsFeedbackResults = {
      ...SUMMARY,
      view: 'full',
      withheldGroups: [],
      comments: [],
      responses: [{ reviewer: PEER_1, relationship: 'peer', state: 'submitted', submittedAt: NOW_ISH, declineReason: null, answers: [{ questionId: 'delivers', rating: 4, text: null }], withheld: false }],
    };
    await openFeedback(signedIn({}, { ...overview(() => OVERVIEW), ...on(WS_FEEDBACK_ENDPOINTS['API-263'], () => full) }), `/feedback/results/${REQ.about}`);
    expect(screen.getByRole('button', { name: FEEDBACK.results.download })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: 'Peer P1' })).toBeTruthy();
  });

  it('is "Page not found" for a request the person has no basis to read', async () => {
    await openFeedback(signedIn({}, { ...overview(() => OVERVIEW), ...on(WS_FEEDBACK_ENDPOINTS['API-263'], () => apiError('NOT_FOUND', 404)) }), `/feedback/results/${REQ.about}`);
    expect(screen.queryByRole('heading', { level: 1, name: FEEDBACK.results.title('x') })).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/not found/i);
  });
});
