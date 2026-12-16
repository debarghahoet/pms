// @vitest-environment happy-dom
// The feedback lists with a lot of data and with none (ui-standards, "Scale: design for any number"): 200 requests (the most the API reads) with names of 60
// characters, and none. Layout itself is measured in a browser (the lane's capture script); what a unit test can hold is the
// structure that keeps it: a page of rows and no more, long text in a cell that fades out, and a card of fixed height whether it is
// full or empty.
import type { WsFeedbackOverview } from '@pms/contracts/api';
import { within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { signedIn, wsPerson } from '../../testing/fakeWorker.ts';
import { FEEDBACK } from './copy.ts';
import { EMPTY, FAR, OVERVIEW, openFeedback, overview, useFeedbackTestSetup } from './fixtures.ts';
import { PAGE_SIZE } from './list/TableCard.tsx';

useFeedbackTestSetup();

const LONG = (n: number): string => `Person ${String(n).padStart(3, '0')} ${'with a very long name '.repeat(3)}`.slice(0, 60).trimEnd();
const BIG: WsFeedbackOverview = {
  ...OVERVIEW,
  toGive: Array.from({ length: 200 }, (_, n) => ({
    requestId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    title: LONG(n),
    subject: wsPerson(2000 + n, LONG(n)),
    relationship: 'peer' as const,
    state: 'pending' as const,
    requestState: 'open' as const,
    dueOn: FAR,
    anonymity: 'anonymous' as const,
    questionCount: 3,
    footer: { kind: 'request' as const, state: 'open' as const, view: 'none' as const, canClose: false, canRelease: false, mine: 'pending' as const },
  })),
};
const card = (): HTMLElement => {
  const found = document.querySelector<HTMLElement>('main [data-component="card"][data-fixed]');
  expect(found, 'the list is in a fixed-height card').not.toBeNull();
  return found as HTMLElement;
};

describe('Feedback at scale', () => {
  it('shows one page of 200 requests (the most the API reads) in a fixed card that scrolls inside', async () => {
    await openFeedback(signedIn({}, overview(() => BIG)));
    const found = card();
    expect(within(found).getAllByRole('row')).toHaveLength(PAGE_SIZE + 1);
    expect(found.closest('[data-height="chart"]')).not.toBeNull();
    expect(found.querySelector('[data-component="scroll-area"]')).not.toBeNull();
    expect(found.querySelector('[data-component="data-table"]')?.hasAttribute('data-truncate')).toBe(true);
    expect(within(found).getByRole('status').textContent).toBe(FEEDBACK.card.range(1, PAGE_SIZE, 200));
  });

  it('keeps the same fixed card, empty, with one muted line and no button: the header offers the actions', async () => {
    await openFeedback(signedIn({}, overview(() => EMPTY)));
    const found = card();
    expect(found.closest('[data-height="chart"]')).not.toBeNull();
    expect(within(found).getByText(FEEDBACK.empty.give.message)).toBeTruthy();
    expect(within(found).queryByRole('button', { name: /^(give feedback|new request)$/i })).toBeNull();
  });
});
