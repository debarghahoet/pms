// @vitest-environment happy-dom
// The response drawer on the fake Worker: it opens from its address (and from the old page's), the required answers, sending them, declining,
// the read-only states, focus in and back out, and the same box before and after the request arrives.
import { WS_FEEDBACK_ENDPOINTS, type WsFeedbackDetail } from '@pms/contracts/api';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { drawerBox } from '../../../testing/drawerBox.ts';
import { apiError, on, signedIn } from '../../../testing/fakeWorker.ts';
import { dueText } from '../common/dates.ts';
import { FEEDBACK } from '../copy.ts';
import { SHORT_FORM } from '../../_kit/StepBody.tsx';
import { heldFooterOf } from './formShape.ts';
import { DETAIL, FAR, OVERVIEW, QUESTIONS, REQ, detail, openFeedback, overview, posts, press, useFeedbackTestSetup } from '../fixtures.ts';

useFeedbackTestSetup();

const T = FEEDBACK.respond;
const OPEN = `/feedback?tab=give&respond=${REQ.give}`;
const drawer = () => screen.findByRole('dialog', { name: T.titleLoading });
const sendsOk = on(WS_FEEDBACK_ENDPOINTS['API-264'], ({ params }) => ({ id: params.id, state: 'submitted' as const }));
const base = () => ({ ...overview(() => OVERVIEW), ...detail(() => DETAIL), ...sendsOk });
/** A request of more questions than a drawer shows whole. */
const LONG: WsFeedbackDetail = {
  ...DETAIL,
  questions: [...QUESTIONS, { id: 'q4', kind: 'text', text: 'What helps them most?', required: false }, { id: 'q5', kind: 'text', text: 'What gets in their way?', required: false }],
};

describe('Feedback: the response drawer', () => {
  it('opens from its address over To give, with whom it is for and who sees it, and the old response address goes there', async () => {
    const { router, history } = await openFeedback(signedIn({}, base()), `/feedback/respond/${REQ.give}`);
    const panel = await drawer();
    expect(router.state.location.pathname).toBe('/feedback');
    expect(router.state.location.search).toMatchObject({ tab: 'give', respond: REQ.give });
    expect(history.length).toBe(1); // the redirect took the old address's own entry
    expect(within(panel).getByText(T.heading('Report A1', dueText(FAR)), { exact: false })).toBeTruthy();
    expect(within(panel).getByText(T.visibleAnonymous('Report A1'))).toBeTruthy();
    // the page behind stays: To give's list is there
    expect(screen.getByRole('tab', { name: FEEDBACK.tabs.give, hidden: true }).getAttribute('aria-selected')).toBe('true');
  });

  it('asks for what is required, shows the summary, then sends the answers, closes and tells the list', async () => {
    const worker = signedIn({}, base());
    const { router } = await openFeedback(worker, OPEN);
    const panel = await drawer();
    // a short request is one part: no step list, and the send is in the footer from the start
    expect(within(panel).queryByRole('navigation', { name: T.stepsLabel })).toBeNull();
    await press(T.submit);
    const summary = await within(panel).findByRole('group', { name: "There's a problem" });
    expect(document.activeElement).toBe(summary);
    expect(within(summary).getAllByRole('link').length).toBe(2);
    expect(posts(worker, `/api/v1/feedback/requests/${REQ.give}/respond`)).toHaveLength(0);

    const group = within(panel).getByRole('radiogroup', { name: new RegExp(QUESTIONS[0]?.text ?? '') });
    await act(() => fireEvent.click(within(group).getByRole('radio', { name: '4' })));
    await act(() => fireEvent.change(within(panel).getByRole('textbox', { name: QUESTIONS[1]?.text ?? '' }), { target: { value: 'Keeps shipping on time' } }));
    await press(T.submit);
    expect((await screen.findAllByText(T.submitted)).length).toBeGreaterThan(0);
    const [sent] = posts(worker, `/api/v1/feedback/requests/${REQ.give}/respond`);
    expect(sent?.body).toEqual({
      answers: [
        { questionId: 'delivers', rating: 4, text: null },
        { questionId: 'keep_doing', rating: null, text: 'Keeps shipping on time' },
      ],
    });
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('respond'));
    expect(router.state.location.pathname).toBe('/feedback');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: T.titleLoading })).toBeNull());
  });

  it('keeps what was typed when the drawer is closed and opened again, and forgets it once the answers are sent', async () => {
    const worker = signedIn({}, base());
    const { router } = await openFeedback(worker, OPEN);
    let panel = await drawer();
    const keep = await within(panel).findByRole('textbox', { name: QUESTIONS[1]?.text ?? '' });
    await act(() => fireEvent.change(keep, { target: { value: 'Keeps shipping on time' } }));
    await act(() => fireEvent.click(within(within(panel).getByRole('radiogroup', { name: new RegExp(QUESTIONS[0]?.text ?? '') })).getByRole('radio', { name: '4' })));
    await act(() => fireEvent.keyDown(panel, { key: 'Escape' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: T.titleLoading })).toBeNull());
    expect(posts(worker, `/api/v1/feedback/requests/${REQ.give}/respond`)).toHaveLength(0);
    await act(() => router.navigate({ href: OPEN }));
    panel = await drawer();
    await waitFor(() => expect((within(panel).getByRole('textbox', { name: QUESTIONS[1]?.text ?? '' }) as HTMLTextAreaElement).value).toBe('Keeps shipping on time'));
    expect((within(panel).getByRole('radio', { name: '4' }) as HTMLInputElement).checked).toBe(true);
    await press(T.submit);
    await waitFor(() => expect(posts(worker, `/api/v1/feedback/requests/${REQ.give}/respond`)).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: T.titleLoading })).toBeNull());
    await act(() => router.navigate({ href: OPEN }));
    panel = await drawer();
    expect((await within(panel).findByRole('textbox', { name: QUESTIONS[1]?.text ?? '' }) as HTMLTextAreaElement).value).toBe(''); // sent: nothing is kept
  });

  it('a long request comes a question at a time: the send is on the last, and a send with a gap goes back to it', async () => {
    const worker = signedIn({}, { ...overview(() => OVERVIEW), ...detail(() => LONG), ...sendsOk });
    await openFeedback(worker, OPEN);
    const panel = await drawer();
    expect(within(panel).getByRole('navigation', { name: T.stepsLabel })).toBeTruthy();
    expect(within(panel).queryByRole('button', { name: T.submit })).toBeNull();
    for (let step = 1; step < LONG.questions.length; step++) await press('Next');
    await press(T.submit);
    expect(await within(panel).findByRole('group', { name: "There's a problem" })).toBeTruthy();
    expect(within(panel).getByRole('group', { name: T.part(1) })).toBeTruthy(); // back on the first part with something to fix
    expect(posts(worker, `/api/v1/feedback/requests/${REQ.give}/respond`)).toHaveLength(0);
  });

  it('moves focus into the drawer when it opens and back to the link that opened it when it closes', async () => {
    const { router } = await openFeedback(signedIn({}, base()), '/feedback?tab=give');
    const opener = screen.getByRole('link', { name: FEEDBACK.table.answerFor(FEEDBACK.table.answer, 'Report A1') });
    act(() => opener.focus());
    // the app's links navigate through React Aria's router provider, which these tests do not mount: the press goes to the router as it would
    await act(() => router.navigate({ href: opener.getAttribute('href') ?? '' }));
    const panel = await drawer();
    await waitFor(() => expect(panel.contains(document.activeElement)).toBe(true));
    expect(router.state.location.search).toMatchObject({ respond: REQ.give });
    await act(() => fireEvent.keyDown(panel, { key: 'Escape' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: T.titleLoading })).toBeNull());
    expect(router.state.location.search).not.toHaveProperty('respond');
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('opens from the request drawer\'s Answer: the request drawer gives way, so two drawers are never open, and Back returns to it', async () => {
    const { router } = await openFeedback(signedIn({}, base()), `/feedback?tab=give&request=${REQ.give}`);
    const request = await screen.findByRole('dialog', { name: 'Feedback for Report A1' });
    const answer = await within(request).findByRole('button', { name: FEEDBACK.drawer.answer });
    await act(() => fireEvent.click(answer));
    await drawer();
    expect(router.state.location.search).toMatchObject({ respond: REQ.give });
    expect(router.state.location.search).not.toHaveProperty('request');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    act(() => router.history.back());
    await waitFor(() => expect(router.state.location.search).toMatchObject({ request: REQ.give }));
    expect(await screen.findByRole('dialog', { name: 'Feedback for Report A1' })).toBeTruthy();
  });
});

/** The words of the footer's buttons, in order, that are drawn (a held send waiting in a slot is not). */
const footerWords = (panel: HTMLElement): string[] => {
  const bar = panel.querySelector<HTMLElement>('[data-component="action-bar"]');
  return bar === null ? [] : within(bar).queryAllByRole('button').filter((button) => button.dataset['hidden'] === undefined).map((button) => button.textContent ?? '');
};
const hintOf = (panel: HTMLElement): string | null => within(panel).queryByText(T.hint)?.textContent ?? null;

describe('Feedback: the footer held while the request loads is the one it will have (zero layout shift)', () => {
  const row = OVERVIEW.toGive[0]!;
  const FIVE = [...QUESTIONS, ...LONG.questions.slice(3)];
  const mineOf = (state: 'pending' | 'submitted' | 'declined') => ({ ...DETAIL.mine!, state, answers: state === 'submitted' ? [{ questionId: 'delivers', rating: 5, text: null }] : [] });
  const CASES: Array<{ name: string; row: Partial<typeof row>; loaded: WsFeedbackDetail; words: string[] }> = [
    { name: 'four questions or fewer: one part, the send alone with Decline', row: { questionCount: 3 }, loaded: DETAIL, words: [T.decline, T.submit] },
    { name: 'exactly four questions is still one part', row: { questionCount: 4 }, loaded: { ...DETAIL, questions: [...QUESTIONS, LONG.questions[3]!] }, words: [T.decline, T.submit] },
    { name: 'five questions: a part at a time', row: { questionCount: 5 }, loaded: { ...DETAIL, questions: FIVE }, words: [T.decline, T.steps.previous, T.steps.next] },
    { name: 'already answered: the update, and no Decline', row: { questionCount: 3, state: 'submitted' }, loaded: { ...DETAIL, mine: mineOf('submitted') }, words: [T.update] },
    { name: 'already answered, a long request: the update in the last part, and no Decline', row: { questionCount: 5, state: 'submitted' }, loaded: { ...DETAIL, questions: FIVE, mine: mineOf('submitted') }, words: [T.steps.previous, T.steps.next] },
    { name: 'declined: no Decline', row: { questionCount: 3, state: 'declined' }, loaded: { ...DETAIL, mine: mineOf('declined') }, words: [T.submit] },
    { name: 'not open: the notice, Close alone', row: { questionCount: 5, requestState: 'closed' }, loaded: { ...DETAIL, state: 'closed', mine: mineOf('submitted') }, words: [T.close] },
  ];
  it.each(CASES)('$name', async ({ row: changes, loaded, words }) => {
    let release: (answer: WsFeedbackDetail) => void = () => undefined;
    const held = new Promise<WsFeedbackDetail>((resolve) => (release = resolve));
    const worker = signedIn({}, { ...overview(() => ({ ...OVERVIEW, toGive: [{ ...row, ...changes }] })), ...on(WS_FEEDBACK_ENDPOINTS['API-262'], () => held), ...sendsOk });
    await openFeedback(worker, OPEN);
    const panel = await drawer();
    expect(panel.querySelector('[data-part="drawer-pending"]')).toBeTruthy();
    const loading = drawerBox(panel);
    const loadingWords = footerWords(panel);
    const loadingHint = hintOf(panel);
    expect([...loadingWords].sort()).toEqual([...words].sort());
    // one panel, one scrolling body, the footer in one bar; a held send is told apart by its reason, not by a silent disabled button
    expect(loading).toMatchObject({ size: 'lg', scrollAreas: 1, footer: { bar: true, position: 'drawer', status: false, buttons: words.length } });
    const [first] = within(panel).queryAllByRole('button', { name: words[0] ?? '' });
    if (!words.includes(T.close)) expect(first?.getAttribute('aria-disabled')).toBe('true');
    await act(async () => release(loaded));
    await waitFor(() => expect(panel.querySelector('[data-part="drawer-pending"]')).toBeNull());
    expect(drawerBox(panel)).toEqual(loading);
    expect([...footerWords(panel)].sort()).toEqual([...loadingWords].sort());
    expect(hintOf(panel)).toEqual(loadingHint);
  });

  it.each([
    ['five questions, in parts', LONG, [T.decline, T.steps.previous, T.steps.next]],
    ['three questions, whole', DETAIL, [T.decline, T.submit]],
    ['a request that is closed', { ...DETAIL, state: 'closed' as const, mine: mineOf('submitted') }, [T.close]],
  ])('does not guess a footer for a request that is not in the lists that were read: it opens once the request has loaded, with its final footer (%s)', async (_name, loaded, words) => {
    let release: (answer: WsFeedbackDetail) => void = () => undefined;
    const held = new Promise<WsFeedbackDetail>((resolve) => (release = resolve));
    const worker = signedIn({}, { ...overview(() => ({ ...OVERVIEW, toGive: [] })), ...on(WS_FEEDBACK_ENDPOINTS['API-262'], () => held), ...sendsOk });
    await openFeedback(worker, OPEN);
    // the page is there, and no drawer: its footer is known only from the request
    await screen.findByRole('tab', { name: FEEDBACK.tabs.give, hidden: true });
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => release(loaded));
    const panel = await drawer();
    // the first frame the drawer has is the loaded one
    expect(panel.querySelector('[data-part="drawer-pending"]')).toBeNull();
    expect([...footerWords(panel)].sort()).toEqual([...words].sort());
  });

  it('opens at once for a request whose row is known, and a request the server refuses opens as a message and Close', async () => {
    const worker = signedIn({}, { ...overview(() => ({ ...OVERVIEW, toGive: [] })), ...on(WS_FEEDBACK_ENDPOINTS['API-262'], () => apiError('NOT_FOUND', 404)), ...sendsOk });
    await openFeedback(worker, OPEN);
    const panel = await drawer();
    expect(within(panel).getByText(FEEDBACK.drawer.missing)).toBeTruthy();
    expect([...footerWords(panel)]).toEqual([T.close]);
  });

  it('is decided by the row alone: closed, answered, declined, short and long', () => {
    expect(heldFooterOf({ state: 'pending', requestState: 'open', questionCount: SHORT_FORM })).toEqual({ kind: 'form', steps: false, update: false, decline: true });
    expect(heldFooterOf({ state: 'pending', requestState: 'open', questionCount: SHORT_FORM + 1 })).toEqual({ kind: 'form', steps: true, update: false, decline: true });
    expect(heldFooterOf({ state: 'pending', requestState: 'open', questionCount: 0 })).toMatchObject({ steps: false });
    expect(heldFooterOf({ state: 'submitted', requestState: 'open', questionCount: 3 })).toEqual({ kind: 'form', steps: false, update: true, decline: false });
    expect(heldFooterOf({ state: 'declined', requestState: 'open', questionCount: 3 })).toEqual({ kind: 'form', steps: false, update: false, decline: false });
    for (const requestState of ['closed', 'released'] as const) expect(heldFooterOf({ state: 'pending', requestState, questionCount: 9 })).toEqual({ kind: 'notice' });
  });
});

describe('Feedback: the response drawer, states', () => {
  it('declines with a reason from the drawer, and closes', async () => {
    const worker = signedIn({}, { ...base(), ...on(WS_FEEDBACK_ENDPOINTS['API-265'], ({ params }) => ({ id: params.id, state: 'declined' as const })) });
    const { router } = await openFeedback(worker, OPEN);
    const panel = await drawer();
    await press(T.decline);
    const confirm = await screen.findByRole('alertdialog', { name: FEEDBACK.decline.title });
    act(() => fireEvent.change(within(confirm).getByRole('textbox', { name: new RegExp(FEEDBACK.decline.reason) }), { target: { value: 'I have not worked with them' } }));
    await act(() => fireEvent.click(within(confirm).getByRole('button', { name: FEEDBACK.decline.confirm })));
    expect((await screen.findAllByText(FEEDBACK.decline.done)).length).toBeGreaterThan(0);
    expect(posts(worker, `/api/v1/feedback/requests/${REQ.give}/decline`)[0]?.body).toEqual({ reason: 'I have not worked with them' });
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('respond'));
    expect(panel).toBeTruthy();
  });

  it('shows the answers read-only once the request is closed, and says so to someone not asked, or when the read fails', async () => {
    const closed = { ...DETAIL, state: 'closed' as const, mine: { ...DETAIL.mine!, state: 'submitted' as const, answers: [{ questionId: 'delivers', rating: 5, text: null }] } };
    await openFeedback(signedIn({}, { ...overview(() => OVERVIEW), ...detail(() => closed) }), OPEN);
    let panel = await drawer();
    expect(await within(panel).findByText(`${T.closed.title}. ${T.closed.body}`)).toBeTruthy();
    expect(within(panel).getByText(FEEDBACK.results.ratingOf(5))).toBeTruthy();
    expect(within(panel).queryByRole('button', { name: T.submit })).toBeNull();
    expect(within(panel).getAllByRole('button', { name: T.close })).toHaveLength(2); // the header's and the footer's
    cleanup();

    await openFeedback(signedIn({}, { ...overview(() => OVERVIEW), ...detail(() => ({ ...DETAIL, mine: null })) }), OPEN);
    panel = await drawer();
    expect(await within(panel).findByText(`${T.notReviewer.title}. ${T.notReviewer.body}`)).toBeTruthy();
    cleanup();

    await openFeedback(signedIn({}, { ...overview(() => OVERVIEW), ...detail(() => apiError('NOT_FOUND', 404)) }), OPEN);
    panel = await drawer();
    expect(await within(panel).findByText(FEEDBACK.drawer.missing)).toBeTruthy();
  });

  it('shows nothing the viewed person wrote while viewing as them', async () => {
    const worker = signedIn({ viewingAs: { displayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2099-12-09T05:30:00.000Z' } }, base());
    await openFeedback(worker, OPEN);
    const panel = await drawer();
    expect(await within(panel).findByText(T.viewOnly)).toBeTruthy();
    expect(within(panel).queryByRole('textbox')).toBeNull();
    expect(worker.calls.filter((call) => call.startsWith('GET /api/v1/feedback/requests/'))).toHaveLength(0);
  });
});
