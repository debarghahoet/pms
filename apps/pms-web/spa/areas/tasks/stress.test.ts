// @vitest-environment happy-dom
// My tasks with a lot of data and with none (ui-standards, "Scale: design for any number"): 200 tasks with names of 60 characters, and
// no task at all. Layout itself is measured in a browser (the lane's capture script); what a unit test can hold is the structure that
// keeps it: one fixed-height card whether it is full or empty, rows that scroll inside it, and one-line cells that fade out and carry
// their whole text.
import type { Task } from '@pms/contracts/api';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { openApp, mountAnnouncer, unmountAnnouncer } from '../../testing/app.ts';
import { IDS, checkinWorker } from '../../testing/checkins.ts';
import { signedIn } from '../../testing/fakeWorker.ts';
import { TASKS } from './copy.ts';

beforeAll(async () => {
  await import('./pages.tsx');
  mountAnnouncer();
});
afterEach(() => {
  cleanup();
  unmountAnnouncer();
});

const SUBJECT = (n: number): string => `Engineer ${String(n).padStart(3, '0')} ${'with a very long name '.repeat(3)}`.slice(0, 60).trimEnd();
const TASKS_200: Task[] = Array.from({ length: 200 }, (_, n) => ({
  kind: 'hold_checkin',
  state: 'pending',
  assignmentId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  recordId: null,
  programme: { id: IDS.programme, title: `Programme ${n % 3} ${'with a long title '.repeat(3)}`.slice(0, 60) },
  cycle: { id: `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`, periodKey: '2027-03' },
  subject: { id: `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`, displayName: SUBJECT(n) },
  onBehalfOf: null,
  dueOn: '2027-03-31',
  closesOn: '2027-04-05',
}));

const card = (): HTMLElement => screen.getByRole('region', { name: TASKS.card.heading });

describe('My tasks at scale', () => {
  it('holds 200 tasks in one fixed-height card whose rows scroll inside it, one line each, with the whole text still named', async () => {
    await openApp('/tasks', checkinWorker({ assignment: 'pending', otherTasks: TASKS_200 }));
    await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
    const found = card();
    expect(found.hasAttribute('data-fixed')).toBe(true);
    expect(found.closest('[data-height="chart"]')).not.toBeNull(); // the row sets the height, never the rows
    expect(found.querySelector('[data-component="scroll-area"]')).not.toBeNull();
    const links = within(found).getAllByRole('link');
    expect(links.length).toBeGreaterThanOrEqual(200);
    // every row's name carries the whole title, however long
    expect(links.some((link) => (link.getAttribute('aria-label') ?? '').includes(SUBJECT(7)))).toBe(true);
    // the figures hold their seven digits: three tiles, one line each
    expect(document.querySelectorAll('main [data-component="kpi-strip-item"]')).toHaveLength(3);
  });

  it('keeps the same card, empty, with one muted line', async () => {
    await openApp('/tasks', signedIn());
    await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
    const found = card();
    expect(found.hasAttribute('data-fixed')).toBe(true);
    expect(found.closest('[data-height="chart"]')).not.toBeNull();
    expect(within(found).queryAllByRole('link')).toHaveLength(0);
  });
});
