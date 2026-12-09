// @vitest-environment happy-dom
// The results page on the fake Worker: the subject's summary with a small group withheld, the full view with its CSV,
// and a request the person has no basis to read.
import { WS_FEEDBACK_ENDPOINTS, type WsFeedbackResults } from '@pms/contracts/api';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SESSION, apiError, on, signedIn } from '../../../testing/fakeWorker.ts';
import { FEEDBACK } from '../copy.ts';
import { ME, NOW_ISH, OVERVIEW, PEER_1, QUESTIONS, REQ, openFeedback, overview, useFeedbackTestSetup } from '../fixtures.ts';

useFeedbackTestSetup();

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

  it('keeps its headings in order: one h1, each section an h2 and each card in it an h3', async () => {
    await openFeedback(signedIn({}, { ...overview(() => OVERVIEW), ...on(WS_FEEDBACK_ENDPOINTS['API-263'], () => SUMMARY) }), `/feedback/results/${REQ.about}`);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 2, name: FEEDBACK.results.ratings.title })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 3, name: QUESTIONS[0]?.text ?? '' })).toBeTruthy();
    const levels = screen.getAllByRole('heading').map((heading) => Number(heading.tagName.slice(1)));
    levels.forEach((level, index) => expect(level - (levels[index - 1] ?? 0), `heading ${String(index)}`).toBeLessThanOrEqual(1));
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
