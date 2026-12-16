// @vitest-environment happy-dom
// Goals that cascade, through the fake Worker: "Add aligned goal" on a manager's own goal, the picker of goals to align to
// (grouped, searchable, without the goal itself or its aligned goals), the trail of goals above a goal, and the
// alignment tree at depth. Synthetic people, named by role.
import { WS_OKR_ENDPOINTS, type WsOkrContext } from '@pms/contracts/api';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { fakeId, on, signedIn } from '../../testing/fakeWorker.ts';
import { GOALS } from './copy.ts';
import { CONTEXT, detailOf, goal, installAreaHooks, openGoals } from './fixtures.ts';

installAreaHooks();

const MANAGER = { id: fakeId(20), displayName: 'Manager A' };
const OTHER = { id: fakeId(21), displayName: 'Product Lead' };
const TECH = { id: fakeId(60), name: 'Tech' };
const PRODUCT = { id: fakeId(61), name: 'Product' };
const quiet = {
  ...on(WS_OKR_ENDPOINTS['API-211'], () => ({ items: [] })),
  ...on(WS_OKR_ENDPOINTS['API-212'], () => ({ items: [] })),
  ...on(WS_OKR_ENDPOINTS['API-215'], () => ({ items: [] })),
};
const context = (more: Partial<WsOkrContext> = {}): WsOkrContext => ({ ...CONTEXT, me: { departmentId: TECH.id, managerIds: [MANAGER.id] }, ...more });

describe('Goals: add an aligned goal from your own goal', () => {
  it('is offered on a manager’s own individual goal, opens the new-goal form aligned to it, and lets the manager choose the owner', async () => {
    const mine = goal(1, { title: 'Raise delivery quality', team: TECH });
    const worker = signedIn(
      {},
      {
        ...on(WS_OKR_ENDPOINTS['API-200'], () => ({ ...{ periodKey: '2026-Q4', truncated: false, previous: null, weekly: { weeks: [], all: [], onTrack: [], atRisk: [], offTrack: [], waiting: [] } }, items: [mine], summary: { total: 1, onTrack: 1, atRisk: 0, offTrack: 0, averageProgress: 40, weightTotal: 50 } })),
        ...on(WS_OKR_ENDPOINTS['API-217'], () => context({ can: { company: false, department: false, assign: true } })),
        ...on(WS_OKR_ENDPOINTS['API-202'], () => detailOf(mine, { can: { ...detailOf(mine).can, alignChild: true } })),
        ...on(WS_OKR_ENDPOINTS['API-216'], () => ({ assigned: 0, remaining: 100 })),
        ...quiet,
      },
    );
    const { router } = await openGoals(worker, `/goals?objective=${mine.id}`);
    const drawer = await screen.findByRole('dialog', { name: mine.title });
    const add = await within(drawer).findByRole('button', { name: GOALS.drawer.children.add });
    await act(() => fireEvent.click(add));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ new: 'individual', parent: mine.id }));
    const form = await screen.findByRole('dialog', { name: GOALS.form.createTitle });
    expect(await within(form).findByRole('combobox', { name: GOALS.form.owner })).toBeTruthy(); // themselves, or one of their reports
    const parent = await within(form).findByRole<HTMLInputElement>('combobox', { name: GOALS.form.parent });
    await waitFor(() => expect(parent.value).toContain(mine.title)); // pre-filled
  });

  it('is not offered where the server does not say so', async () => {
    const mine = goal(1, { title: 'Raise delivery quality' });
    const worker = signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => ({ periodKey: '2026-Q4', items: [mine], truncated: false, previous: null, weekly: { weeks: [], all: [], onTrack: [], atRisk: [], offTrack: [], waiting: [] }, summary: { total: 1, onTrack: 1, atRisk: 0, offTrack: 0, averageProgress: 40, weightTotal: 50 } })), ...on(WS_OKR_ENDPOINTS['API-217'], () => context()), ...on(WS_OKR_ENDPOINTS['API-202'], () => detailOf(mine)), ...quiet });
    await openGoals(worker, `/goals?objective=${mine.id}`);
    const drawer = await screen.findByRole('dialog', { name: mine.title });
    await within(drawer).findByText(GOALS.drawer.children.none);
    expect(within(drawer).queryByRole('button', { name: GOALS.drawer.children.add })).toBeNull();
  });
});

describe('Goals: the trail above a goal', () => {
  it('shows the goals it is aligned to from the top, each opening in place of this one, above the details', async () => {
    const company = goal(2, { title: 'Grow the business', level: 'company' });
    const dept = goal(3, { title: 'Faster delivery', level: 'department', team: TECH, parentId: company.id });
    const boss = goal(4, { title: 'Raise delivery quality', owner: MANAGER, parentId: dept.id });
    const mine = goal(1, { title: 'Cut the build time', parentId: boss.id });
    const worker = signedIn(
      {},
      {
        ...on(WS_OKR_ENDPOINTS['API-200'], () => ({ periodKey: '2026-Q4', items: [mine], truncated: false, previous: null, weekly: { weeks: [], all: [], onTrack: [], atRisk: [], offTrack: [], waiting: [] }, summary: { total: 1, onTrack: 1, atRisk: 0, offTrack: 0, averageProgress: 40, weightTotal: 50 } })),
        ...on(WS_OKR_ENDPOINTS['API-217'], () => context()),
        ...on(WS_OKR_ENDPOINTS['API-202'], ({ params }) =>
          params?.id === boss.id
            ? detailOf(boss, { keyResults: [], ancestors: [company, dept].map((g) => ({ id: g.id, title: g.title, level: g.level, can: g.can })), parent: { id: dept.id, title: dept.title, can: dept.can, level: 'department' }, children: [mine] })
            : detailOf(mine, {
                ancestors: [company, dept, boss].map((g) => ({ id: g.id, title: g.title, level: g.level, can: g.can })),
                parent: { id: boss.id, title: boss.title, level: 'individual', can: boss.can },
              }),
        ),
        ...quiet,
      },
    );
    const { router } = await openGoals(worker, `/goals?objective=${mine.id}`);
    const drawer = await screen.findByRole('dialog', { name: mine.title });
    const trail = await within(drawer).findByRole('navigation', { name: GOALS.drawer.chain });
    expect(within(trail).getAllByRole('button').map((b) => b.textContent)).toEqual(['Grow the business', 'Faster delivery', 'Raise delivery quality']);
    // above the summary: the trail comes first in the body
    expect(trail.compareDocumentPosition(within(drawer).getByRole('progressbar', { name: GOALS.drawer.progress })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await act(() => fireEvent.click(within(trail).getByRole('button', { name: 'Raise delivery quality' })));
    await waitFor(() => expect(router.state.location.search).toMatchObject({ objective: boss.id }));
    const next = await screen.findByRole('dialog', { name: boss.title });
    expect(within(await within(next).findByRole('navigation', { name: GOALS.drawer.chain })).getAllByRole('button')).toHaveLength(2);
  });

  it('shows no trail for a goal that is not aligned to another', async () => {
    const mine = goal(1, { title: 'Raise delivery quality' });
    const worker = signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => ({ periodKey: '2026-Q4', items: [mine], truncated: false, previous: null, weekly: { weeks: [], all: [], onTrack: [], atRisk: [], offTrack: [], waiting: [] }, summary: { total: 1, onTrack: 1, atRisk: 0, offTrack: 0, averageProgress: 40, weightTotal: 50 } })), ...on(WS_OKR_ENDPOINTS['API-217'], () => context()), ...on(WS_OKR_ENDPOINTS['API-202'], () => detailOf(mine)), ...quiet });
    await openGoals(worker, `/goals?objective=${mine.id}`);
    const drawer = await screen.findByRole('dialog', { name: mine.title });
    await within(drawer).findByText(GOALS.drawer.children.none);
    expect(within(drawer).queryByRole('navigation', { name: GOALS.drawer.chain })).toBeNull();
  });
});

describe('Goals: the choice of goal to align to', () => {
  it('lists every active goal of the quarter in groups, the manager’s first, without the goal itself or its aligned goals, and narrows as the person types', async () => {
    const company = goal(2, { title: 'Grow the business', level: 'company', owner: OTHER });
    const dept = goal(3, { title: 'Faster delivery', level: 'department', team: TECH, owner: OTHER });
    const boss = goal(4, { title: 'Raise delivery quality', owner: MANAGER, team: TECH });
    const product = goal(5, { title: 'Support the launch', owner: OTHER, team: PRODUCT });
    const mine = goal(1, { title: 'Cut the build time', parentId: boss.id, team: TECH });
    const child = goal(6, { title: 'Faster pipelines', parentId: mine.id, owner: OTHER, team: PRODUCT });
    const grandchild = goal(7, { title: 'Cache the builds', parentId: child.id, owner: OTHER, team: PRODUCT });
    const all = [grandchild, product, mine, company, child, dept, boss];
    const worker = signedIn(
      {},
      {
        ...on(WS_OKR_ENDPOINTS['API-200'], () => ({ periodKey: '2026-Q4', items: all, truncated: false, previous: null, weekly: { weeks: [], all: [], onTrack: [], atRisk: [], offTrack: [], waiting: [] }, summary: { total: all.length, onTrack: all.length, atRisk: 0, offTrack: 0, averageProgress: 40, weightTotal: 50 } })),
        ...on(WS_OKR_ENDPOINTS['API-217'], () => context()),
        ...on(WS_OKR_ENDPOINTS['API-202'], () => detailOf(mine, { parent: { id: boss.id, title: boss.title, level: 'individual', can: boss.can } })),
        ...quiet,
      },
    );
    await openGoals(worker, `/goals?objective=${mine.id}`);
    const drawer = await screen.findByRole('dialog', { name: mine.title });
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: GOALS.actions.edit })));
    const form = await screen.findByRole('dialog', { name: GOALS.form.editTitle });
    const field = await within(form).findByRole<HTMLInputElement>('combobox', { name: GOALS.form.parent });
    await waitFor(() => expect(field.value).toContain('Raise delivery quality'));
    act(() => field.focus());
    act(() => fireEvent.keyDown(field, { key: 'ArrowDown' }));
    const listed = () => within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent ?? '');
    await waitFor(() => expect(listed().length).toBeGreaterThan(1));
    const options = listed();
    const order = ['Raise delivery quality', 'Faster delivery', 'Grow the business', 'Support the launch'];
    expect(options.map((text) => order.findIndex((title) => text.startsWith(title) || text.includes(title))).filter((i) => i >= 0)).toEqual([0, 1, 2, 3]);
    expect(options.join('|')).not.toMatch(/Cut the build time|Faster pipelines|Cache the builds/);
    expect(options.find((text) => text.includes('Raise delivery quality'))).toContain(GOALS.form.parentGroups.manager);
    expect(options.find((text) => text.includes('Faster delivery'))).toContain(GOALS.form.parentGroups.department);
    expect(options.find((text) => text.includes('Grow the business'))).toContain(GOALS.form.parentGroups.company);
    expect(options.find((text) => text.includes('Support the launch'))).toContain(GOALS.form.parentGroups.other);
    expect(options.find((text) => text.includes('Support the launch'))).toContain('Product Lead');
    // searchable, by goal or by owner
    act(() => fireEvent.change(field, { target: { value: 'Product Lead' } }));
    await waitFor(() => expect(listed().every((text) => text.includes('Product Lead'))).toBe(true));
  });

  it('starts a department goal on the caller’s own department', async () => {
    const worker = signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => ({ periodKey: '2026-Q4', items: [], truncated: false, previous: null, weekly: { weeks: [], all: [], onTrack: [], atRisk: [], offTrack: [], waiting: [] }, summary: { total: 0, onTrack: 0, atRisk: 0, offTrack: 0, averageProgress: 0, weightTotal: 0 } })), ...on(WS_OKR_ENDPOINTS['API-217'], () => context({ departments: [PRODUCT, TECH], can: { company: false, department: true, assign: true } })) });
    await openGoals(worker, '/goals?new=department');
    const form = await screen.findByRole('dialog', { name: GOALS.form.createTitle });
    await within(form).findByRole('textbox', { name: GOALS.form.titleField });
    // the department's select carries its own label; the level's is "Level"
    const shown = within(form).getAllByRole('button').map((button) => button.textContent ?? '');
    expect(shown.some((text) => text.includes('Tech'))).toBe(true);
    expect(shown.some((text) => text.includes('Product'))).toBe(false);
  });
});

describe('Goals: the alignment tree at depth', () => {
  it('shows eight levels, each row at its level, and names the level from the fifth down where the indent stops growing', async () => {
    const chain = Array.from({ length: 8 }, (_, i) => goal(i + 1, { title: `Level ${i + 1} goal`, parentId: i === 0 ? null : fakeId(i), childCount: i === 7 ? 0 : 1 }));
    const worker = signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => ({ periodKey: '2026-Q4', items: chain, truncated: false, previous: null, weekly: { weeks: [], all: [], onTrack: [], atRisk: [], offTrack: [], waiting: [] }, summary: { total: 8, onTrack: 8, atRisk: 0, offTrack: 0, averageProgress: 40, weightTotal: 0 } })), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) });
    await openGoals(worker, '/goals?view=alignment');
    const tree = await screen.findByRole('treegrid', { name: GOALS.tree.label });
    const rows = await within(tree).findAllByRole('row');
    expect(rows.map((row) => row.getAttribute('aria-level'))).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
    rows.forEach((row, index) => {
      if (index + 1 < 5) expect(row.textContent).not.toContain('Level ' + (index + 1) + ' ·');
      else expect(row.textContent).toContain(GOALS.tree.depth(index + 1));
    });
  });
});
