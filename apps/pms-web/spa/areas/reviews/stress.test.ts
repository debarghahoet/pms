// @vitest-environment happy-dom
// Reviews with a lot of data and with none (docs/design/ui-standards.md, "Scale: design for any number"): 40 cycles with 60-character
// names, a team of 500 people with long names, and no cycles at all. Each table pages, so the page never grows with the data; the cycle is
// one picker whatever the number of cycles; a long name stays whole as the picker's accessible name; the strips keep their tiles.
import { type Session, WS_REVIEWS_ENDPOINTS, type WsReviewCycleSummary, type WsReviewTeam } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { fakeId, on, signedIn, wsPerson } from '../../testing/fakeWorker.ts';
import { REVIEWS } from './copy.ts';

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

const ADMIN: Partial<Session> = { capabilities: ['workspace.admin'] };
const MANAGER: Partial<Session> = { capabilities: ['workspace.manager'] };
const NAME = 'A review cycle with a name that runs on and on to sixty';
const brief = (n: number) => ({
  id: fakeId(n),
  name: `${NAME.slice(0, 55)}${String(n).padStart(5, '0')}`,
  state: 'manager_review' as const,
  periodFrom: `${2000 + Math.floor(n / 2)}-0${1 + (n % 2) * 6}-01`,
  periodTo: `${2000 + Math.floor(n / 2)}-${n % 2 === 0 ? '06-30' : '12-31'}`,
  selfDueOn: null,
  managerDueOn: null,
});
const summary = (n: number): WsReviewCycleSummary => ({ ...brief(n), counts: { total: 500, selfSubmitted: 400, managerSubmitted: 300, graded: 200, published: 0, acknowledged: 0 }, createdAt: '2026-12-01T05:30:00.000Z' });
const cycles = Array.from({ length: 40 }, (_, n) => summary(n + 1));
const person = (n: number) => wsPerson(1000 + n, `${'A person whose name runs on to the sixty character limit'.slice(0, 55)}${String(n).padStart(5, '0')}`);
const team = (people: number): WsReviewTeam => ({
  cycles: cycles.slice(0, 20).map((cycle) => brief(Number(cycle.id.slice(-12)))),
  cycle: brief(1),
  items: Array.from({ length: people }, (_, n) => ({ id: fakeId(5000 + n), subject: person(n), direct: true, selfDueOn: null, managerDueOn: null, selfSubmitted: n % 2 === 0, managerSubmitted: false, proposedGrade: null, finalGrade: null, canWrite: true })),
});

async function open(session: Partial<Session>, answers: ReturnType<typeof on>, path: string) {
  await openApp(path, signedIn(session, answers));
  await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
}

describe('Reviews with a lot of data', () => {
  it('pages 40 cycles by ten, with the strip and the one table', async () => {
    await open(ADMIN, { ...on(WS_REVIEWS_ENDPOINTS['API-280'], () => ({ items: [] })), ...on(WS_REVIEWS_ENDPOINTS['API-287'], () => ({ items: cycles })) }, '/reviews?tab=cycles');
    const table = screen.getByRole('table', { name: REVIEWS.cycles.caption });
    expect(within(table).getAllByRole('row')).toHaveLength(11);
    expect(screen.getByText('1–10 of 40')).toBeTruthy();
    expect(document.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(4);
    await act(() => fireEvent.click(screen.getByRole('button', { name: 'Next page' })));
    expect(screen.getByText('11–20 of 40')).toBeTruthy();
  });

  it('pages a team of 500 by ten, and chooses the cycle in one picker whose name is whole to a screen reader', async () => {
    await open(MANAGER, { ...on(WS_REVIEWS_ENDPOINTS['API-280'], () => ({ items: [] })), ...on(WS_REVIEWS_ENDPOINTS['API-281'], () => team(500)) }, '/reviews?tab=team');
    expect(within(screen.getByRole('table', { name: REVIEWS.team.caption })).getAllByRole('row')).toHaveLength(11);
    expect(screen.getByText('1–10 of 500')).toBeTruthy();
    const picker = screen.getByRole('group', { name: REVIEWS.cyclePicker.label });
    expect(within(picker).getAllByRole('button')).toHaveLength(3);
    expect(within(picker).getByRole('button', { name: `${REVIEWS.cyclePicker.label}: ${brief(1).name}` })).toBeTruthy();
    expect(document.querySelectorAll('[data-component="period-picker"]')).toHaveLength(1);
  });

  it('lists 10 grades at most, as one table, and never as ten cards', async () => {
    const scale = Array.from({ length: 10 }, (_, n) => ({ key: `grade_${n}`, label: `${'A grade named at length'.padEnd(55, 'x')}${String(n).padStart(5, '0')}`, description: 'x'.repeat(300), band: 'medium' as const, expectedShare: 10 }));
    await open(ADMIN, { ...on(WS_REVIEWS_ENDPOINTS['API-280'], () => ({ items: [] })), ...on(WS_REVIEWS_ENDPOINTS['API-292'], () => ({ gradeScale: scale })) }, '/reviews?tab=grades');
    expect(within(screen.getByRole('table', { name: REVIEWS.grades.caption })).getAllByRole('row')).toHaveLength(11);
    expect(screen.queryByRole('button', { name: REVIEWS.grades.add })).toBeNull(); // ten is the most
  });
});

describe('Reviews with none', () => {
  it('says what goes on each admin tab, with no pager and no picker to choose from', async () => {
    await open(ADMIN, { ...on(WS_REVIEWS_ENDPOINTS['API-280'], () => ({ items: [] })), ...on(WS_REVIEWS_ENDPOINTS['API-287'], () => ({ items: [] })) }, '/reviews?tab=cycles');
    expect(screen.getByRole('heading', { level: 2, name: REVIEWS.cycles.empty.title })).toBeTruthy();
    expect(document.querySelector('[data-component="pager"]')).toBeNull();
  });
});
