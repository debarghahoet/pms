// @vitest-environment happy-dom
// A request in the drawer over the list, on the fake Worker: its facts and actions from its address, declining with a
// reason, a request the person cannot see, and closing one after confirming.
import { WS_FEEDBACK_ENDPOINTS, type WsFeedbackDetail } from '@pms/contracts/api';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiError, fakeId, on, signedIn } from '../../../testing/fakeWorker.ts';
import { FEEDBACK } from '../copy.ts';
import { DETAIL, NOW_ISH, OVERVIEW, PEER_1, REQ, detail, openFeedback, overview, posts, useFeedbackTestSetup } from '../fixtures.ts';

useFeedbackTestSetup();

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

  it('draws its footer from the request\'s row while the request is read, the buttons held, so the same buttons are in the same places when it arrives', async () => {
    let release: (answer: WsFeedbackDetail) => void = () => undefined;
    const held = new Promise<WsFeedbackDetail>((resolve) => (release = resolve));
    const worker = signedIn({}, { ...overview(() => OVERVIEW), ...on(WS_FEEDBACK_ENDPOINTS['API-262'], () => held) });
    await openFeedback(worker, `/feedback?request=${REQ.give}`);
    const drawer = await screen.findByRole('dialog');
    const footer = (): HTMLElement => [...drawer.children].find((part) => part.matches('[class*="footer"]')) as HTMLElement;
    const names = (): string[] => within(footer()).queryAllByRole('button').map((button) => button.textContent ?? '');
    const bar = footer();
    // the row says: asked to answer, still pending, request open: Decline and Answer, held (each says why)
    expect(names()).toEqual([FEEDBACK.drawer.decline, FEEDBACK.drawer.answer]);
    for (const button of within(footer()).queryAllByRole('button')) expect(button.getAttribute('aria-disabled') ?? button.hasAttribute('disabled')).toBeTruthy();
    const before = names();
    await act(async () => release(DETAIL));
    expect(await within(drawer).findByRole('button', { name: FEEDBACK.drawer.answer })).toBeTruthy();
    expect(footer()).toBe(bar); // the same bar
    expect(names()).toEqual(before); // the same buttons, in the same order
  });

  it('keeps its headings in order: the drawer’s title is an h2 and each block under it an h3, after the page’s one h1', async () => {
    const worker = signedIn({}, { ...overview(() => OVERVIEW), ...detail(() => ({ ...DETAIL, mine: { ...DETAIL.mine!, state: 'declined', declineReason: 'Busy' } })) });
    await openFeedback(worker, `/feedback?request=${REQ.give}`);
    const drawer = await screen.findByRole('dialog', { name: 'Feedback for Report A1' });
    expect(await within(drawer).findByRole('heading', { level: 3, name: FEEDBACK.drawer.yourAnswer })).toBeTruthy();
    expect(within(drawer).getByRole('heading', { level: 2, name: 'Feedback for Report A1' })).toBeTruthy();
    // the page behind a modal is hidden from assistive technology, so the dialog's own outline is what is read
    const levels = within(drawer).getAllByRole('heading').map((heading) => Number(heading.tagName.slice(1)));
    levels.forEach((level, index) => expect(level - (levels[index - 1] ?? 1), `heading ${String(index)}`).toBeLessThanOrEqual(1));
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
