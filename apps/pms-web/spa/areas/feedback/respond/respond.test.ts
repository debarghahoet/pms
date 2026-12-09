// @vitest-environment happy-dom
// The response page on the fake Worker: the required answers, sending them, and the read-only states.
import { WS_FEEDBACK_ENDPOINTS } from '@pms/contracts/api';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { on, signedIn } from '../../../testing/fakeWorker.ts';
import { FEEDBACK } from '../copy.ts';
import { DETAIL, OVERVIEW, QUESTIONS, REQ, detail, openFeedback, overview, posts, press, useFeedbackTestSetup } from '../fixtures.ts';

useFeedbackTestSetup();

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
    // one question at a time: the send is on the last part, and a send with something missing goes back to the first part that has it
    expect(screen.queryByRole('button', { name: FEEDBACK.respond.submit })).toBeNull();
    for (let step = 1; step < QUESTIONS.length; step++) await press('Next');
    await press(FEEDBACK.respond.submit);
    expect((await screen.findAllByText(FEEDBACK.respond.ratingRequired)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(FEEDBACK.respond.textRequired).length).toBeGreaterThan(0);
    expect(posts(worker, `/api/v1/feedback/requests/${REQ.give}/respond`)).toHaveLength(0);

    const group = screen.getByRole('radiogroup', { name: new RegExp(QUESTIONS[0]?.text ?? '') });
    await act(() => fireEvent.click(within(group).getByRole('radio', { name: '4' })));
    await press('Next');
    const keep = screen.getByRole('textbox', { name: QUESTIONS[1]?.text ?? '' });
    await act(() => fireEvent.change(keep, { target: { value: 'Keeps shipping on time' } }));
    for (let step = 2; step < QUESTIONS.length; step++) await press('Next');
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
