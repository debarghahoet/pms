// @vitest-environment happy-dom
// Reviews' accessibility, through the fake Worker: one h1 and levels that never skip on every screen, a table's real
// semantics, "Required" said in words, each grade card's buttons named for their grade with the move announced and focus put
// where the person can carry on, and focus back on the opener when a drawer closes. Every person is a role label.
import { type Session, WS_REVIEWS_ENDPOINTS, type WsReviewDetail } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { act, cleanup, configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { announced, mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { fakeId, on, signedIn, wsPerson } from '../../testing/fakeWorker.ts';
import { REVIEWS } from './copy.ts';

// the whole suite runs on a loaded machine: a drawer or a page that takes a second to open is slow, not broken
configure({ asyncUtilTimeout: 5000 });

beforeAll(async () => {
  await Promise.all([import('./pages.tsx'), import('./review/ReviewPage.tsx'), import('../home/pages.tsx')]);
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
/** Next, in a review form shown one part at a time. */
const next = () => act(() => fireEvent.click(screen.getByRole('button', { name: REVIEWS.review.steps.next })));
const click = (element: HTMLElement) => act(() => fireEvent.click(element));
const press = (name: string) => click(screen.getByRole('button', { name }));
/** The form is in a drawer a button opens. */
const openForm = async (button: string): Promise<void> => {
  await press(button);
  await screen.findByRole('dialog');
};

const SCALE = [
  { key: 'outstanding', label: 'Outstanding', description: 'Well beyond the role.', band: 'high', expectedShare: 10 },
  { key: 'exceeds', label: 'Exceeds expectations', description: 'More than agreed.', band: 'high', expectedShare: 20 },
  { key: 'meets', label: 'Meets expectations', description: 'What was agreed.', band: 'medium', expectedShare: 50 },
  { key: 'partially_meets', label: 'Partially meets expectations', description: 'Some gaps.', band: 'low', expectedShare: 15 },
  { key: 'needs_improvement', label: 'Needs improvement', description: 'Short of the role.', band: 'low', expectedShare: 5 },
] as const;
const brief = (n: number, state: 'draft' | 'self_review' | 'manager_review' | 'calibration' | 'published' | 'closed') => ({
  id: fakeId(n),
  name: `Half year ${n}`,
  state,
  periodFrom: '2026-07-01',
  periodTo: '2026-12-31',
  selfDueOn: '2026-12-20',
  managerDueOn: '2027-01-10',
});
const COUNTS = { total: 8, selfSubmitted: 5, managerSubmitted: 2, graded: 0, published: 0, acknowledged: 0 };

/** The headings of the page's main region: exactly one h1, and no level more than one below the one before. */
function expectHeadingOutline(): void {
  const levels = within(screen.getByRole('main')).getAllByRole('heading').map((heading) => Number(heading.tagName.slice(1)));
  expect(levels.filter((level) => level === 1)).toHaveLength(1);
  expect(levels[0]).toBe(1);
  levels.slice(1).forEach((level, at) => expect(level, `heading ${at + 2} of ${levels.join(', ')}`).toBeLessThanOrEqual((levels[at] ?? 0) + 1));
}

function detail(over: Partial<WsReviewDetail> = {}): WsReviewDetail {
  return {
    id: fakeId(201),
    cycle: { ...brief(2, 'self_review'), questions: [{ id: 'achievements', kind: 'text', text: 'What are you most proud of achieving?', required: true }, { id: 'growth', kind: 'text', text: 'Where do you want to grow next?', required: false }], gradeScale: [...SCALE] },
    subject: wsPerson(11, 'Report A1', { designation: 'Engineer' }),
    manager: wsPerson(5, 'Manager A'),
    viewer: { self: true, manager: false, recordedManager: false, admin: false },
    can: { writeSelf: true, writeManager: false, calibrate: false, acknowledge: false },
    selfDueOn: '2026-12-20',
    managerDueOn: '2027-01-10',
    self: null,
    assessment: null,
    proposedGrade: null,
    proposedPotential: null,
    finalGrade: null,
    finalPotential: null,
    promotion: null,
    calibrationNote: null,
    publishedAt: null,
    acknowledgedAt: null,
    acknowledgementNote: null,
    context: { goals: { objectives: [{ id: fakeId(300), title: 'Raise onboarding completion', status: 'at_risk', progress: 70, weight: 60, keyResultCount: 2 }], averageProgress: 70 }, targets: [], feedback: null },
    history: [{ id: fakeId(100), cycle: brief(1, 'closed'), finalGrade: { key: 'meets', label: 'Meets expectations', tier: 'middle' } }],
    ...over,
  };
}

/** The words an element is described by, read the way a screen reader reads them. */
const description = (element: HTMLElement): string =>
  (element.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ');

describe('Reviews: headings and tables', () => {
  it('has one h1 and no skipped level on My reviews, Team, Cycles and the review page', async () => {
    const mine = { items: [{ id: fakeId(102), cycle: brief(2, 'self_review'), selfDueOn: '2026-12-20', selfSubmittedAt: null, publishedAt: null, acknowledgedAt: null, finalGrade: null, next: 'write_self' as const }] };
    await openApp('/reviews', signedIn({}, on(WS_REVIEWS_ENDPOINTS['API-280'], () => mine)));
    expectHeadingOutline();
    cleanup();

    const team = {
      cycles: [brief(2, 'self_review')],
      cycle: brief(2, 'self_review'),
      items: [{ id: fakeId(201), subject: wsPerson(11, 'Report A1', { designation: 'Engineer' }), direct: true, selfDueOn: '2026-12-20', managerDueOn: '2027-01-10', selfSubmitted: true, managerSubmitted: false, proposedGrade: null, finalGrade: null, canWrite: true }],
    };
    await openApp('/reviews?tab=team', signedIn(MANAGER, { ...on(WS_REVIEWS_ENDPOINTS['API-280'], () => mine), ...on(WS_REVIEWS_ENDPOINTS['API-281'], () => team) }));
    expectHeadingOutline();
    expect(screen.getByRole('table', { name: REVIEWS.team.caption })).toBeTruthy();
    cleanup();

    const cycles = { items: [{ ...brief(2, 'self_review'), counts: COUNTS, createdAt: '2026-12-01T05:30:00.000Z' }] };
    await openApp('/reviews?tab=cycles', signedIn(ADMIN, { ...on(WS_REVIEWS_ENDPOINTS['API-280'], () => mine), ...on(WS_REVIEWS_ENDPOINTS['API-281'], () => team), ...on(WS_REVIEWS_ENDPOINTS['API-287'], () => cycles) }));
    expectHeadingOutline();
    expect(screen.getByRole('table', { name: REVIEWS.cycles.caption })).toBeTruthy();
    cleanup();

    await openApp(`/reviews/${fakeId(201)}`, signedIn({}, on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail())));
    expectHeadingOutline();
    expect(screen.getByRole('complementary', { name: REVIEWS.review.context.heading })).toBeTruthy();
  });

  it('has one h1 and no skipped level on the grade scale', async () => {
    await openApp('/reviews?tab=grades', signedIn(ADMIN, on(WS_REVIEWS_ENDPOINTS['API-292'], () => ({ gradeScale: [...SCALE] }))));
    expectHeadingOutline();
  });
});

describe('Reviews: required fields said in words', () => {
  it("marks the self review's required question, its optional one and the grade", async () => {
    await openApp(`/reviews/${fakeId(201)}`, signedIn({}, on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail())));
    await openForm(REVIEWS.review.self.write);
    expect(description(screen.getByLabelText(/What are you most proud/))).toContain(REVIEWS.required);
    await next();
    expect(description(screen.getByLabelText(/Where do you want to grow/))).toContain(REVIEWS.review.self.optional);
    expect(description(screen.getByLabelText(/Where do you want to grow/))).not.toContain(REVIEWS.required);
    await next();
    expect(screen.getByRole('radiogroup', { name: REVIEWS.review.self.suggested }).getAttribute('aria-required')).toBe('true');
    expect(description(screen.getByRole('radiogroup', { name: REVIEWS.review.self.suggested }))).toContain(REVIEWS.required);
  });

  it("says how much of the limit a written answer has used, and says Required on the manager's fields", async () => {
    await openApp(`/reviews/${fakeId(201)}`, signedIn({}, on(WS_REVIEWS_ENDPOINTS['API-282'], () => detail())));
    await openForm(REVIEWS.review.self.write);
    await act(() => fireEvent.change(screen.getByLabelText(/What are you most proud/), { target: { value: 'Shipped it.' } }));
    expect(description(screen.getByLabelText(/What are you most proud/))).toContain(REVIEWS.charCount(11, 4000));
    cleanup();

    const managerView = detail({ viewer: { self: false, manager: true, recordedManager: true, admin: false }, can: { writeSelf: false, writeManager: true, calibrate: false, acknowledge: false }, cycle: { ...detail().cycle, ...brief(2, 'manager_review') } });
    await openApp(`/reviews/${fakeId(201)}`, signedIn(MANAGER, on(WS_REVIEWS_ENDPOINTS['API-282'], () => managerView)));
    await openForm(REVIEWS.review.manager.write);
    for (const name of [REVIEWS.review.manager.comments, REVIEWS.review.manager.grade, REVIEWS.review.manager.potential]) {
      const field = screen.queryByRole('radiogroup', { name }) ?? screen.getByLabelText(name);
      expect(description(field), name).toContain(REVIEWS.required);
      if (name !== REVIEWS.review.manager.potential) await next(); // one part at a time
    }
  });

  it('says Required under the cycle name and the grade name', async () => {
    await openApp('/reviews?tab=grades&grade=outstanding', signedIn(ADMIN, on(WS_REVIEWS_ENDPOINTS['API-292'], () => ({ gradeScale: [...SCALE] }))));
    const drawer = await screen.findByRole('dialog', { name: 'Outstanding' });
    for (const field of within(drawer).getAllByLabelText(REVIEWS.grades.fields.label)) expect(description(field as HTMLElement)).toContain(REVIEWS.required);
  });
});

describe('Reviews: the grade scale by keyboard and screen reader', () => {
  const open = async (grade: string) => {
    await openApp(`/reviews?tab=grades&grade=${grade}`, signedIn(ADMIN, on(WS_REVIEWS_ENDPOINTS['API-292'], () => ({ gradeScale: [...SCALE] }))));
    return screen.findByRole('dialog', { name: /./ });
  };
  const names = () => within(screen.getByRole('table', { name: REVIEWS.grades.caption })).getAllByRole('row').slice(1).map((row) => (row.textContent ?? '').replace(/^Grade/, ''));

  it("names the drawer's buttons for its grade, and holds a move that goes nowhere in its place, with its reason (the buttons never move between grades)", async () => {
    let drawer = await open('outstanding');
    const up = within(drawer).getByRole('button', { name: REVIEWS.grades.upFor('Outstanding') });
    expect(up.getAttribute('aria-disabled')).toBe('true');
    expect(document.getElementById(up.getAttribute('aria-describedby') ?? '')?.textContent).toBe(REVIEWS.grades.firstGrade);
    expect(within(drawer).getByRole('button', { name: REVIEWS.grades.downFor('Outstanding') }).textContent).toBe(REVIEWS.grades.down);
    expect(within(drawer).getByRole('button', { name: REVIEWS.grades.removeFor('Outstanding') })).toBeTruthy();
    cleanup();
    drawer = await open('needs_improvement');
    const down = within(drawer).getByRole('button', { name: REVIEWS.grades.downFor('Needs improvement') });
    expect(down.getAttribute('aria-disabled')).toBe('true');
    expect(document.getElementById(down.getAttribute('aria-describedby') ?? '')?.textContent).toBe(REVIEWS.grades.lastGrade);
    expect(within(drawer).getByRole('button', { name: REVIEWS.grades.upFor('Needs improvement') })).toBeTruthy();
  });

  it('announces a move and keeps focus on the button that moved it', async () => {
    await open('outstanding');
    await press(REVIEWS.grades.downFor('Outstanding'));
    await waitFor(() => expect(announced()).toContain(REVIEWS.grades.moved('Outstanding', 2, 5)));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: REVIEWS.grades.downFor('Outstanding') }));
    expect(names().slice(0, 2).map((row) => row.slice(0, 10))).toEqual(['Exceeds ex', 'Outstandin']);
  });

  it('puts focus on the opposite move when the pressed one goes because the grade reached an end', async () => {
    await open('exceeds');
    await press(REVIEWS.grades.upFor('Exceeds expectations'));
    // now first: it has no "Move up", so focus lands on its "Move down"
    expect(document.activeElement).toBe(screen.getByRole('button', { name: REVIEWS.grades.downFor('Exceeds expectations') }));
  });

  it('announces a removal and closes the drawer on the table, one grade shorter', async () => {
    await open('meets');
    await press(REVIEWS.grades.removeFor('Meets expectations'));
    await waitFor(() => expect(announced()).toContain(REVIEWS.grades.removed('Meets expectations')));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(names()).toHaveLength(4);
    expect(names().some((row) => row.startsWith('Meets expectations'))).toBe(false);
  });

  it('announces an added grade and opens its drawer with focus on its name', async () => {
    await openApp('/reviews?tab=grades', signedIn(ADMIN, on(WS_REVIEWS_ENDPOINTS['API-292'], () => ({ gradeScale: [...SCALE] }))));
    await press(REVIEWS.grades.add);
    await waitFor(() => expect(announced()).toContain(REVIEWS.grades.added(6)));
    const drawer = await screen.findByRole('dialog', { name: REVIEWS.grades.gradeN(6) });
    expect(names()).toHaveLength(6);
    await waitFor(() => expect(document.activeElement).toBe(within(drawer).getByLabelText(REVIEWS.grades.fields.label)));
  });
});

describe('Reviews: focus after an overlay closes', () => {
  it('returns focus to the button that opened the new-cycle drawer when it is cancelled', async () => {
    const cycles = { items: [{ ...brief(2, 'self_review'), counts: COUNTS, createdAt: '2026-12-01T05:30:00.000Z' }] };
    await openApp('/reviews?tab=cycles', signedIn(ADMIN, { ...on(WS_REVIEWS_ENDPOINTS['API-280'], () => ({ items: [] })), ...on(WS_REVIEWS_ENDPOINTS['API-281'], () => ({ cycles: [], cycle: null, items: [] })), ...on(WS_REVIEWS_ENDPOINTS['API-287'], () => cycles), ...on(WS_REVIEWS_ENDPOINTS['API-295'], () => ({ departments: [], everyone: 3 })) }));
    const opener = screen.getByRole('button', { name: REVIEWS.cycles.create });
    await act(async () => opener.focus());
    await click(opener);
    const drawer = await screen.findByRole('dialog', { name: REVIEWS.cycles.new.title });
    await click(within(drawer).getByRole('button', { name: REVIEWS.cycles.new.cancel }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: REVIEWS.cycles.create })));
  });
});
