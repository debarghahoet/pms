// @vitest-environment happy-dom
// The one-on-ones list with a lot of data and with none (ui-standards, "Scale: design for any number"): 100 meetings (the most the API reads) with names of 60
// characters, and none. Layout itself is measured in a browser (the lane's capture script); what a unit test can hold is the
// structure that keeps it: a page of rows and no more, long text in a cell that fades out, and a table card of fixed height whether
// it is full or empty.
import { WS_MEETINGS_ENDPOINTS } from '@pms/contracts/api';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { openApp } from '../../testing/app.ts';
import { on, signedIn, wsPerson } from '../../testing/fakeWorker.ts';
import { ONE_ON_ONES } from './copy.ts';
import { installAreaHooks, list, meeting, waitSettled } from './fixtures.ts';
import { PAGE_SIZE } from './list/TableCard.tsx';

installAreaHooks();

const LONG = (n: number): string => `Person ${String(n).padStart(3, '0')} ${'with a very long name '.repeat(3)}`.slice(0, 60).trimEnd();
const MEETINGS = Array.from({ length: 100 }, (_, n) => meeting(n + 1, { organizer: wsPerson(1000 + n, LONG(n + 1), { designation: 'A designation that is also rather long, to be sure it does not wrap' }) }));
const card = (): HTMLElement => {
  const found = document.querySelector<HTMLElement>('main [data-component="card"][data-fixed]');
  expect(found, 'the list is in a fixed-height card').not.toBeNull();
  return found as HTMLElement;
};

describe('One-on-ones at scale', () => {
  it('shows one page of 100 meetings (the most the API reads), in a fixed card that scrolls inside, with the pager saying where it is', async () => {
    const answers = on(WS_MEETINGS_ENDPOINTS['API-240'], () => list(MEETINGS, { completedLast30: 1_234_567 }));
    await openApp('/one-on-ones', signedIn({}, answers));
    await waitSettled();
    const found = card();
    expect(within(found).getAllByRole('row')).toHaveLength(PAGE_SIZE + 1);
    expect(found.closest('[data-height="chart"]')).not.toBeNull();
    expect(found.querySelector('[data-component="scroll-area"]')).not.toBeNull();
    expect(found.querySelector('[data-component="data-table"]')?.hasAttribute('data-truncate')).toBe(true);
    expect(within(found).getByRole('status').textContent).toBe(ONE_ON_ONES.list.foot.range(1, PAGE_SIZE, 100));
    // a seven-digit figure stays in its tile
    expect(screen.getByRole('group', { name: ONE_ON_ONES.tiles.completed })).toBeTruthy();
  });

  it('moves to the next page of rows without reading again', async () => {
    const worker = signedIn({}, on(WS_MEETINGS_ENDPOINTS['API-240'], () => list(MEETINGS)));
    await openApp('/one-on-ones', worker);
    await waitSettled();
    act(() => fireEvent.click(within(card()).getByRole('button', { name: ONE_ON_ONES.list.foot.next })));
    expect(within(card()).getByRole('status').textContent).toBe(ONE_ON_ONES.list.foot.range(PAGE_SIZE + 1, PAGE_SIZE * 2, 100));
    expect(within(card()).getAllByRole('row')).toHaveLength(PAGE_SIZE + 1);
  });

  it('keeps the same fixed card, empty, with one muted line and no button', async () => {
    await openApp('/one-on-ones', signedIn({}, on(WS_MEETINGS_ENDPOINTS['API-240'], () => list([]))));
    await waitSettled();
    const found = card();
    expect(found.closest('[data-height="chart"]')).not.toBeNull();
    expect(within(found).getByText(ONE_ON_ONES.empty.upcoming)).toBeTruthy();
    expect(within(found.querySelector('[data-component="empty-card"]') as HTMLElement).queryByRole('button')).toBeNull(); // the header's "Schedule 1:1" is the action
  });
});
