// @vitest-environment happy-dom
// A target that counts toward a goal, through the fake Worker: the optional Goal field of the stepped form and of the edit form
// (the eligible goals read for the people and dates, "No goal" first, each named with its level, the body sent, the refusals in
// plain words), and the "Counts toward" fact of the target's drawer. Synthetic people, by role.
import { toast } from '@pms/ui';
import { WS_TARGETS_ENDPOINTS, type WsTarget, type WsTargetDetail, type WsTargetGoalChoice } from '@pms/contracts/api';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { apiError, fakeId, on, signedIn, wsPerson } from '../../testing/fakeWorker.ts';
import { TARGETS } from './copy.ts';
import { target as baseTarget } from './testTarget.ts';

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

const REPORT = wsPerson(2, 'Report A1');
const COMPANY: WsTargetGoalChoice = { id: fakeId(70), title: 'Grow the business', level: 'company', departmentName: null, periodKey: '2026-Q4' };
const DEPARTMENT: WsTargetGoalChoice = { id: fakeId(71), title: 'Faster delivery', level: 'department', departmentName: 'Tech', periodKey: '2026-Q4' };
const OWN: WsTargetGoalChoice = { id: fakeId(72), title: 'Ship the billing rewrite', level: 'individual', departmentName: null, periodKey: '2026-Q4' };
const GOAL = { id: DEPARTMENT.id, title: DEPARTMENT.title, level: 'department' as const };

const linked: WsTarget = { ...baseTarget({ subject: REPORT, metricName: 'Leads generated' }), id: fakeId(20), goal: GOAL };
const plain: WsTarget = { ...baseTarget({ subject: REPORT, metricName: 'Calls made' }), id: fakeId(21) };

const detailOf = (t: WsTarget): WsTargetDetail => ({ target: t, entries: [], changes: [], canEdit: true, canEnter: true });
const choices = (seen: string[] = []) =>
  on(WS_TARGETS_ENDPOINTS['API-228'], ({ query }) => {
    seen.push(`${query.subjectPersonIds}|${query.periodFrom}|${query.periodTo}`);
    return { items: [COMPANY, DEPARTMENT, OWN] };
  });
const managerWorker = (more: Record<string, ReturnType<typeof on>[string]> = {}) =>
  signedIn({ capabilities: ['workspace.manager'] }, {
    ...on(WS_TARGETS_ENDPOINTS['API-220'], () => ({ items: [], truncated: false })),
    ...on(WS_TARGETS_ENDPOINTS['API-221'], ({ query }) => ({ items: query.scope === 'past' ? [] : [linked, plain], truncated: false, departments: [] })),
    ...on(WS_TARGETS_ENDPOINTS['API-222'], () => ({ items: [REPORT, wsPerson(3, 'Report A2')] })),
    ...on(WS_TARGETS_ENDPOINTS['API-223'], ({ params }) => detailOf(params.id === linked.id ? linked : plain)),
    ...more,
  });

async function openTargets(worker: ReturnType<typeof managerWorker>, path: string) {
  const app = await openApp(path, worker);
  await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
  return app;
}

/** The create drawer on its last step, for Report A1. */
async function lastStep(worker: ReturnType<typeof managerWorker>): Promise<HTMLElement> {
  await openTargets(worker, '/targets?view=team');
  await act(() => fireEvent.click(document.querySelector<HTMLElement>('[data-tour="targets.primary"]') as HTMLElement));
  const drawer = await screen.findByRole('dialog', { name: TARGETS.form.createTitle });
  const next = () => act(() => fireEvent.click(within(drawer).getByRole('button', { name: TARGETS.form.next })));
  act(() => fireEvent.click(within(drawer).getByRole('checkbox', { name: /Report A1/ })));
  await next();
  act(() => fireEvent.change(within(drawer).getByRole('textbox', { name: new RegExp(TARGETS.form.metric) }), { target: { value: 'Calls made' } }));
  const value = within(drawer).getByRole('textbox', { name: new RegExp(TARGETS.form.target) });
  act(() => value.focus());
  act(() => fireEvent.change(value, { target: { value: '2500' } }));
  act(() => value.blur());
  await next();
  return drawer;
}

const listed = () => within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent ?? '');

describe('the Goal field of the form that sets a target', () => {
  it('starts on "No goal", lists the goals that fit with their level, and sends the one chosen', async () => {
    let sent: Record<string, unknown> = {};
    const seen: string[] = [];
    const worker = managerWorker({ ...choices(seen), ...on(WS_TARGETS_ENDPOINTS['API-224'], ({ body }) => { sent = body as Record<string, unknown>; return { ids: [fakeId(60)] }; }) });
    const drawer = await lastStep(worker);
    const field = await within(drawer).findByRole<HTMLInputElement>('combobox', { name: TARGETS.form.goal });
    expect(field.value).toBe(TARGETS.form.noGoal);
    // read for the people chosen and the dates of the step
    await waitFor(() => expect(seen).toEqual([`${REPORT.id}|2026-12-01|2026-12-31`]));
    act(() => field.focus());
    act(() => fireEvent.keyDown(field, { key: 'ArrowDown' }));
    await waitFor(() => expect(listed()).toHaveLength(4));
    const options = listed();
    expect(options[0]).toContain(TARGETS.form.noGoal);
    expect(options.find((o) => o.includes('Grow the business'))).toContain(TARGETS.form.goalLevel.company);
    expect(options.find((o) => o.includes('Faster delivery'))).toContain('Tech'); // a department goal names the department
    expect(options.find((o) => o.includes('Ship the billing rewrite'))).toContain(TARGETS.form.goalLevel.individual);
    act(() => fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Faster delivery/ })));
    // the summary says it before anything is sent
    await waitFor(() => expect(within(drawer).getByText(TARGETS.form.summaryGoal)).toBeTruthy());
    expect(within(drawer).getAllByText('Faster delivery').length).toBeGreaterThan(0);
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: TARGETS.form.create })));
    expect((await screen.findAllByText(TARGETS.form.created(1))).length).toBeGreaterThan(0);
    expect(sent).toMatchObject({ subjectPersonIds: [REPORT.id], objectiveId: DEPARTMENT.id });
  });

  it('sends no goal when none is chosen, and shows no "Counts toward" in the summary', async () => {
    let sent: Record<string, unknown> = {};
    const worker = managerWorker({ ...choices(), ...on(WS_TARGETS_ENDPOINTS['API-224'], ({ body }) => { sent = body as Record<string, unknown>; return { ids: [fakeId(60)] }; }) });
    const drawer = await lastStep(worker);
    await within(drawer).findByRole('combobox', { name: TARGETS.form.goal });
    expect(within(drawer).queryByText(TARGETS.form.summaryGoal)).toBeNull();
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: TARGETS.form.create })));
    await screen.findAllByText(TARGETS.form.created(1));
    expect(sent.objectiveId ?? null).toBeNull();
  });

  it('says in plain words why the server refused a goal, beside the field, and keeps the form open', async () => {
    const refuse = on(WS_TARGETS_ENDPOINTS['API-224'], () => {
      return apiError('VALIDATION_FAILED', 400, { fields: ['objectiveId'], code: 'goal_period' });
    });
    const drawer = await lastStep(managerWorker({ ...choices(), ...refuse }));
    await within(drawer).findByRole('combobox', { name: TARGETS.form.goal });
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: TARGETS.form.create })));
    expect(await within(drawer).findByText(TARGETS.form.errors.goal.goal_period)).toBeTruthy();
    expect(within(drawer).getByRole('button', { name: TARGETS.form.create })).toBeTruthy();
  });

  it('is filled in with the goal the target counts toward when it is edited, and clearing it sends null', async () => {
    let sent: Record<string, unknown> = {};
    const worker = managerWorker({ ...choices(), ...on(WS_TARGETS_ENDPOINTS['API-225'], ({ body }) => { sent = body as Record<string, unknown>; return { id: linked.id }; }) });
    await openTargets(worker, `/targets?view=team&target=${linked.id}&do=edit`);
    const drawer = await screen.findByRole('dialog', { name: TARGETS.form.editTitle });
    const field = await within(drawer).findByRole<HTMLInputElement>('combobox', { name: TARGETS.form.goal });
    await waitFor(() => expect(field.value).toBe('Faster delivery'));
    act(() => field.focus());
    act(() => fireEvent.keyDown(field, { key: 'ArrowDown' }));
    await waitFor(() => expect(listed().length).toBeGreaterThan(1));
    act(() => fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: new RegExp(TARGETS.form.noGoal) })));
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: TARGETS.form.save })));
    await waitFor(() => expect(sent).toMatchObject({ metricName: 'Leads generated', objectiveId: null }));
  });

  it('lets go of a goal that is not among those that fit, so the form never sends one the server would refuse', async () => {
    // the target counts toward Faster delivery, but for these dates only the company's goal fits
    const worker = managerWorker(on(WS_TARGETS_ENDPOINTS['API-228'], () => ({ items: [COMPANY] })));
    await openTargets(worker, `/targets?view=team&target=${linked.id}&do=edit`);
    const drawer = await screen.findByRole('dialog', { name: TARGETS.form.editTitle });
    const field = await within(drawer).findByRole<HTMLInputElement>('combobox', { name: TARGETS.form.goal });
    await waitFor(() => expect(field.value).toBe(TARGETS.form.noGoal));
  });
});

describe('the "Counts toward" fact of a target', () => {
  it('names the goal in the drawer, and opens it in the Goals drawer', async () => {
    await openTargets(managerWorker(), `/targets?view=team&target=${linked.id}`);
    const drawer = await screen.findByRole('dialog', { name: 'Leads generated' });
    const fact = await within(drawer).findByRole('link', { name: 'Faster delivery' });
    expect(fact.getAttribute('href')).toBe(`/goals?objective=${DEPARTMENT.id}`);
    const term = within(drawer).getByText(TARGETS.details.countsToward);
    expect(term.tagName).toBe('DT');
    expect(term.parentElement?.textContent).toContain('Faster delivery');
  });

  it('is not there for a target that counts toward no goal', async () => {
    await openTargets(managerWorker(), `/targets?view=team&target=${plain.id}`);
    const drawer = await screen.findByRole('dialog', { name: 'Calls made' });
    await within(drawer).findByText(TARGETS.details.setBy);
    expect(within(drawer).queryByText(TARGETS.details.countsToward)).toBeNull();
  });

  it('is held in its place while the target is read, when the list row already says it has one', async () => {
    const slow = managerWorker(on(WS_TARGETS_ENDPOINTS['API-223'], () => new Promise<WsTargetDetail>(() => undefined)));
    await openTargets(slow, `/targets?view=team&target=${linked.id}`);
    const drawer = await screen.findByRole('dialog', { name: 'Leads generated' });
    expect(within(drawer).getByText(TARGETS.details.countsToward)).toBeTruthy();
    expect(within(drawer).queryByRole('link', { name: 'Faster delivery' })).toBeNull();
  });
});
