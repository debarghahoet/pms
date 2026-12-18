// @vitest-environment happy-dom
// Targets with a lot of data and with none (docs/design/ui-standards.md, "Scale: design for any number"): 200 targets with 60-character
// names and 7-digit values, a team of 200 rows, and nothing at all. The list pages, so the page never grows with the data; the strip keeps its
// four tiles; the quarter is one picker, however many quarters it offers; a long name stays whole for a screen reader.
import { WS_TARGETS_ENDPOINTS, type WsTarget } from '@pms/contracts/api';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { toast } from '@pms/ui';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { fakeId, on, signedIn, wsPerson } from '../../testing/fakeWorker.ts';
import { TARGETS } from './copy.ts';
import { quarterWindow } from './model.ts';

beforeAll(async () => {
  await import('./pages.tsx');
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

const LONG = 'A target whose name runs on to the sixty characters limit.'.padEnd(60, 'x').slice(0, 60);
const many = (count: number, subject = wsPerson(100, 'Sample Person')): WsTarget[] =>
  Array.from({ length: count }, (_, n) => ({
    id: fakeId(1000 + n),
    subject,
    setBy: { id: fakeId(1), displayName: 'Manager A' },
    metricName: `${LONG.slice(0, 55)}${String(n).padStart(5, '0')}`,
    unit: 'number',
    direction: 'higher',
    aggregation: 'sum',
    cadence: 'daily',
    periodLabel: 'Q4 2026',
    periodFrom: '2026-10-01',
    periodTo: '2026-12-31',
    targetValue: 9_999_999_000,
    state: 'active',
    goal: null,
    actualValue: 8_888_888_000,
    achievementPercent: 88,
    elapsedPercent: 70,
    pace: 'ahead',
    entryCount: 30,
    lastEntryOn: '2026-12-08',
    entryDue: false,
    trend: [1, 2, 3],
  }));
const mine = (items: readonly WsTarget[]) => on(WS_TARGETS_ENDPOINTS['API-220'], ({ query }) => ({ items: query.scope === 'past' ? [] : [...items], truncated: false }));
const team = (items: readonly WsTarget[]) => on(WS_TARGETS_ENDPOINTS['API-221'], ({ query }) => ({ items: query.scope === 'past' ? [] : [...items], truncated: false, departments: [] }));
const list = () => within(document.querySelector('[data-tour="targets.list"]') as HTMLElement);

async function open(worker: ReturnType<typeof signedIn>, path = '/targets') {
  const app = await openApp(path, worker);
  await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
  return app;
}

describe('Targets with a lot of data', () => {
  it('shows eight cards of 200, 7-digit values whole, long names whole to a screen reader, and a pager for the rest', async () => {
    await open(signedIn({}, mine(many(200))));
    expect(list().getAllByRole('listitem')).toHaveLength(8);
    expect(screen.getByText('1–8 of 200')).toBeTruthy();
    expect(list().getAllByText('88,88,888').length).toBe(8);
    expect(list().getAllByText('of 99,99,999').length).toBe(8);
    expect(list().getByRole('link', { name: `${LONG.slice(0, 55)}00000` })).toBeTruthy();
    // the strip has its four tiles, whatever the number
    expect(document.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(4);
    await act(() => fireEvent.click(screen.getByRole('button', { name: 'Next page' })));
    expect(screen.getByText('9–16 of 200')).toBeTruthy();
    expect(list().getAllByRole('listitem')).toHaveLength(8);
  });

  it('pages a team of 200 rows by ten', async () => {
    await open(signedIn({ capabilities: ['workspace.manager'] }, { ...mine([]), ...team(many(200, wsPerson(2, 'Report A1')))}), '/targets?view=team');
    const table = screen.getByRole('table', { name: TARGETS.team.caption });
    expect(within(table).getAllByRole('row')).toHaveLength(11);
    expect(screen.getByText('1–10 of 200')).toBeTruthy();
  });

  it('offers the quarters in one picker, of any number', async () => {
    await open(signedIn({}, mine(many(3))));
    expect(quarterWindow('2026-12-10').length).toBeGreaterThan(8);
    const picker = screen.getByRole('group', { name: TARGETS.period.label });
    expect(within(picker).getAllByRole('button')).toHaveLength(3); // previous, the quarter, next: never a row of quarters
    expect(document.querySelectorAll('[data-component="period-picker"]')).toHaveLength(1);
  });
});

describe('Targets with none', () => {
  it('keeps the strip and the toolbar and says what goes here, with no pager', async () => {
    await open(signedIn({}, mine([])));
    expect(document.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(4);
    expect(screen.getByText(TARGETS.mine.empty.current('current', 'Q4 2026'))).toBeTruthy();
    expect(document.querySelector('[data-component="pager"]')).toBeNull();
    expect(document.querySelector('[data-component="period-picker"]')).not.toBeNull();
  });
});
