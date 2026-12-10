// @vitest-environment happy-dom
// One-on-ones' list on the fake Worker: the figures and tabs, action items across meetings, scheduling, and the skeleton.
import { WS_MEETINGS_ENDPOINTS, WS_ORG_ENDPOINTS, type WsMeetingActionRow, type WsMeetingFigures, type WsMeetingItem, type WsMeetingSummary } from '@pms/contracts/api';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { openApp } from '../../../testing/app.ts';
import { expectOneLineRows } from '../../../testing/oneLine.ts';
import { ORG_ME, apiError, fakeId, on, signedIn, wsPerson } from '../../../testing/fakeWorker.ts';
import { ONE_ON_ONES } from '../copy.ts';
import { DAY, installAreaHooks, list, MANAGER, MEMBER, meeting, press, reads, TODAY, waitSettled } from '../fixtures.ts';

installAreaHooks();

describe('One-on-ones: the list', () => {
  const next = meeting(3, { startTime: '15:30', open: { talkingPoints: 2, actionItems: 1 } });
  const answers = (items: WsMeetingSummary[], figures: Partial<WsMeetingFigures> = {}) =>
    on(WS_MEETINGS_ENDPOINTS['API-240'], ({ query }) => (query.view === 'past' ? list([meeting(-5, { state: 'completed' })], figures) : list(items, figures)));

  it('leads with three figures and their comparison, then the upcoming meetings, each a link to its page', async () => {
    const worker = signedIn({}, answers([next], { next, openActionItems: 3, overdueActionItems: 1, completedLast30: 4, completedPrevious30: 2 }));
    await openApp('/one-on-ones', worker);
    await waitSettled();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(ONE_ON_ONES.title);
    expect(document.title).toBe('1:1s · PMS');
    // the figures: each with its comparison
    expect(screen.getByRole('group', { name: ONE_ON_ONES.tiles.next }).textContent).toContain(ONE_ON_ONES.tiles.inDays(3));
    // the next 1:1 says how far off it is once ("In 3 days") and not again as a date; its line is who and the time
    const nextTile = screen.getByRole('group', { name: ONE_ON_ONES.tiles.next }).textContent ?? '';
    expect(nextTile).toContain('With Tech Manager A, 15:30 IST');
    expect(nextTile).not.toMatch(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2}\b/);
    expect(screen.getByRole('group', { name: ONE_ON_ONES.tiles.actions }).textContent).toContain(ONE_ON_ONES.tiles.overdue(1));
    // the change is one short line at a phone's tile width: the chip, then "vs prior 30 days"
    expect(screen.getByRole('group', { name: ONE_ON_ONES.tiles.completed }).textContent).toContain('+2');
    expect(screen.getByRole('group', { name: ONE_ON_ONES.tiles.completed }).textContent).toContain(ONE_ON_ONES.tiles.vsEarlier);
    expect(ONE_ON_ONES.tiles.vsEarlier.length).toBeLessThanOrEqual(20);
    // each figure opens what it counts
    expect(screen.getByRole('link', { name: ONE_ON_ONES.tiles.openNext }).getAttribute('href')).toBe(`/one-on-ones/meetings/${next.id}`);
    expect(within(screen.getByRole('group', { name: ONE_ON_ONES.tiles.label })).getAllByRole('link')).toHaveLength(1); // the tabs choose, not the tiles
    // the tabs, with their counts; no tab of everyone's meetings for someone who is not an administrator
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Upcoming', 'Past', 'My action items']);
    // the list
    const table = screen.getByRole('table', { name: ONE_ON_ONES.list.caption.upcoming });
    const row = within(table).getAllByRole('row')[1] as HTMLElement;
    expect(row.textContent).toContain('Tech Manager A');
    expect(row.textContent).toContain('15:30 IST');
    expect(row.textContent).toContain('2 talking points, 1 action item');
    expect(within(row).getByRole('link', { name: /Tech Manager A/ }).getAttribute('href')).toBe(`/one-on-ones/meetings/${next.id}`);
    // the tour's landmarks
    for (const part of ['primary', 'views', 'list']) expect(document.querySelector(`[data-tour="one-on-ones.${part}"]`), part).not.toBeNull();
  });

  it('keeps the tab in the URL: Past reads the past meetings', async () => {
    const worker = signedIn({}, answers([next]));
    const { go } = await openApp('/one-on-ones', worker);
    await waitSettled();
    await go('/one-on-ones?tab=past');
    await screen.findByRole('table', { name: ONE_ON_ONES.list.caption.past });
    expect(reads(worker).some((call) => call.includes('view=past'))).toBe(true);
    expect(screen.getByRole('tab', { name: /Past/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText(ONE_ON_ONES.state.completed)).toBeTruthy();
  });

  it('has an empty state with one way forward, and the figures still in their boxes', async () => {
    await openApp('/one-on-ones', signedIn({}, answers([])));
    await waitSettled();
    expect(screen.getByText(ONE_ON_ONES.empty.upcoming)).toBeTruthy();
    expect(screen.getByRole('group', { name: ONE_ON_ONES.tiles.next }).textContent).toContain(ONE_ON_ONES.tiles.nextNone);
    expect(screen.getByRole('group', { name: ONE_ON_ONES.tiles.completed }).textContent).toContain(ONE_ON_ONES.tiles.noEarlier);
    expect(screen.getAllByRole('button', { name: ONE_ON_ONES.schedule }).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/\bof 0\b|\b0%/); // a figure over nothing is not a zero
  });

  it('says it could not load, and its button reads again', async () => {
    let up = false;
    const worker = signedIn({}, on(WS_MEETINGS_ENDPOINTS['API-240'], () => (up ? list([next]) : apiError('INTERNAL', 500))));
    await openApp('/one-on-ones', worker);
    expect(await screen.findByText(ONE_ON_ONES.failed)).toBeTruthy();
    up = true;
    await press(ONE_ON_ONES.list.tryAgain);
    expect(await screen.findByRole('table', { name: ONE_ON_ONES.list.caption.upcoming })).toBeTruthy();
  });

  it('shows an administrator the tab of every meeting, as headers only', async () => {
    const hidden = meeting(4, { access: 'admin', open: null, organizer: wsPerson(7, 'Tech Manager B'), participant: wsPerson(8, 'Tech Engineer B') });
    const worker = signedIn(
      { capabilities: ['workspace.admin'] },
      on(WS_MEETINGS_ENDPOINTS['API-240'], ({ query }) => (query.scope === 'everyone' ? list([hidden]) : list([next]))),
    );
    const { go } = await openApp('/one-on-ones', worker);
    await waitSettled();
    await go('/one-on-ones?tab=everyone');
    const table = await screen.findByRole('table', { name: ONE_ON_ONES.list.caption.everyone });
    expect(within(table).getAllByRole('row')[1]?.textContent).toContain('Tech Manager B and Tech Engineer B');
    expect(screen.getByText(ONE_ON_ONES.list.everyoneNote)).toBeTruthy();
    expect(within(table).queryByText(/talking point/)).toBeNull();
  });

  it("filters an administrator's every-meeting tab with a FilterSelect, not a second Upcoming / Past switch beside the page's own tabs", async () => {
    const hidden = meeting(4, { access: 'admin', open: null, organizer: wsPerson(7, 'Tech Manager B'), participant: wsPerson(8, 'Tech Engineer B') });
    const worker = signedIn({ capabilities: ['workspace.admin'] }, on(WS_MEETINGS_ENDPOINTS['API-240'], () => list([hidden])));
    await openApp('/one-on-ones?tab=everyone', worker);
    await waitSettled();
    expect(screen.queryByRole('radio')).toBeNull();
    const filter = screen.getByRole('button', { name: `${ONE_ON_ONES.list.when.label}: ${ONE_ON_ONES.list.when.upcoming}` });
    await act(async () => {
      fireEvent.click(filter);
    });
    const choices = within(await screen.findByRole('menu')).getAllByRole('menuitemradio');
    expect(choices.map((choice) => choice.textContent)).toEqual([ONE_ON_ONES.list.when.upcoming, ONE_ON_ONES.list.when.past]);
    await act(async () => {
      fireEvent.click(choices[1] as HTMLElement);
    });
    await waitFor(() => expect(reads(worker).some((call) => call.includes('when=past') || call.includes('view=past'))).toBe(true));
    expect(screen.getByRole('button', { name: `${ONE_ON_ONES.list.when.label}: ${ONE_ON_ONES.list.when.past}` })).toBeTruthy();
  });
});

describe('One-on-ones: the list, for everyone', () => {
  it('keeps its headings in order: one h1, then h2, never a skipped level', async () => {
    await openApp('/one-on-ones', signedIn({}, on(WS_MEETINGS_ENDPOINTS['API-240'], () => list([]))));
    await waitSettled();
    const levels = [...document.querySelectorAll('main h1, main h2, main h3, main h4')].map((heading) => Number(heading.tagName.slice(1)));
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    levels.forEach((level, index) => expect(level - (levels[index - 1] ?? 0)).toBeLessThanOrEqual(1));
  });

  it('marks what the schedule form needs in words, and the field that is optional as optional', async () => {
    await openApp('/one-on-ones?schedule=new', signedIn({}, { ...on(WS_ORG_ENDPOINTS['API-340'], () => ({ ...ORG_ME, manager: MANAGER })), ...on(WS_MEETINGS_ENDPOINTS['API-240'], () => list([])) }));
    const dialog = await screen.findByRole('dialog', { name: ONE_ON_ONES.schedule_dialog.title });
    expect(within(dialog).getByText(ONE_ON_ONES.schedule_dialog.withHelp)).toBeTruthy();
    expect(within(dialog).getByText(ONE_ON_ONES.schedule_dialog.dateHelp)).toBeTruthy();
    expect(within(dialog).getByText(ONE_ON_ONES.schedule_dialog.timeHelp)).toBeTruthy();
    expect(within(dialog).getByLabelText(ONE_ON_ONES.schedule_dialog.date).getAttribute('aria-required')).toBe('true');
  });

  it('is view only while an administrator views as someone: no form to open, from the page or from an address', async () => {
    const viewing = { viewingAs: { displayName: 'HR Admin A', startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 1_800_000).toISOString() } };
    await openApp('/one-on-ones?schedule=new', signedIn(viewing, on(WS_MEETINGS_ENDPOINTS['API-240'], () => list([]))));
    await waitSettled();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('link', { name: ONE_ON_ONES.tiles.scheduleOne })).toBeNull();
    expect(screen.getAllByRole('button', { name: ONE_ON_ONES.schedule })[0]?.getAttribute('aria-disabled')).toBe('true');
  });
});

describe('One-on-ones: action items across meetings', () => {
  const row = (n: number, more: Partial<WsMeetingItem> = {}, from: WsMeetingSummary = meeting(-2)): WsMeetingActionRow => ({
    item: { id: fakeId(300 + n), kind: 'action_item', text: `Action ${n}`, authorId: MANAGER.id, ownerId: MEMBER.id, dueOn: DAY(-1), done: false, ordinal: n, carriedOver: false, carriedForward: false, ...more },
    meeting: { id: from.id, scheduledOn: from.scheduledOn, state: from.state, organizer: from.organizer, participant: from.participant },
  });

  it('lists them with owner, due date and the meeting, and ticks one off at once', async () => {
    const items = [row(1), row(2, { ownerId: MANAGER.id, dueOn: null })];
    const worker = signedIn(
      {},
      {
        ...on(WS_MEETINGS_ENDPOINTS['API-240'], () => list([], { openActionItems: 2, overdueActionItems: 1 })),
        ...on(WS_MEETINGS_ENDPOINTS['API-241'], () => ({ items, hasMore: false })),
        ...on(WS_MEETINGS_ENDPOINTS['API-248'], ({ body, params }) => {
          const found = items.find((r) => r.item.id === params.itemId);
          if (found !== undefined) found.item = { ...found.item, done: body.done ?? found.item.done };
          return found?.item ?? apiError('NOT_FOUND', 404);
        }),
      },
    );
    const { go } = await openApp('/one-on-ones', worker);
    await waitSettled();
    await go('/one-on-ones?tab=actions');
    const table = await screen.findByRole('table', { name: ONE_ON_ONES.actions.caption });
    expect(within(table).getAllByRole('row').map((r) => r.textContent)).toEqual([
      expect.stringContaining('Action item'),
      expect.stringContaining(ONE_ON_ONES.actions.overdue),
      expect.stringContaining(ONE_ON_ONES.actions.noDue),
    ]);
    const box = within(table).getByRole('checkbox', { name: 'Action 1' }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    act(() => fireEvent.click(box));
    expect(box.checked).toBe(true); // at once, before the server has answered
    await waitFor(() => expect(worker.calls).toContain(`POST /api/v1/one-on-ones/meetings/${row(1).meeting.id}/items/${row(1).item.id}/update`));
    expect(worker.requests.find((r) => r.url.endsWith('/update'))?.body).toEqual({ done: true });
  });

  it('puts a refused tick back, even when another was ticked straight after it', async () => {
    const items = [row(1), row(2)];
    const worker = signedIn(
      {},
      {
        ...on(WS_MEETINGS_ENDPOINTS['API-240'], () => list([], { openActionItems: 2 })),
        ...on(WS_MEETINGS_ENDPOINTS['API-241'], () => ({ items, hasMore: false })),
        ...on(WS_MEETINGS_ENDPOINTS['API-248'], ({ params }) => {
          if (params.itemId === items[0]?.item.id) return apiError('CONFLICT_STATE', 409);
          const found = items.find((r) => r.item.id === params.itemId);
          if (found !== undefined) found.item = { ...found.item, done: true };
          return found?.item ?? apiError('NOT_FOUND', 404);
        }),
      },
    );
    await openApp('/one-on-ones?tab=actions', worker);
    const table = await screen.findByRole('table', { name: ONE_ON_ONES.actions.caption });
    const first = within(table).getByRole('checkbox', { name: 'Action 1' }) as HTMLInputElement;
    const second = within(table).getByRole('checkbox', { name: 'Action 2' }) as HTMLInputElement;
    act(() => fireEvent.click(first));
    act(() => fireEvent.click(second));
    expect([first.checked, second.checked]).toEqual([true, true]);
    await waitFor(() => expect(worker.calls.filter((call) => call.endsWith('/update'))).toHaveLength(2));
    await waitFor(() => expect((within(table).getByRole('checkbox', { name: 'Action 1' }) as HTMLInputElement).checked).toBe(false));
    expect((within(table).getByRole('checkbox', { name: 'Action 2' }) as HTMLInputElement).checked).toBe(true);
    // and the refusal is said where the person is looking, as an error message that is read out
    await waitFor(() => expect(document.querySelector('main [data-variant="error"][role="status"]')).not.toBeNull());
  });

  it('has an empty state that says where action items come from', async () => {
    await openApp(
      '/one-on-ones?tab=actions',
      signedIn({}, { ...on(WS_MEETINGS_ENDPOINTS['API-240'], () => list([])), ...on(WS_MEETINGS_ENDPOINTS['API-241'], () => ({ items: [], hasMore: false })) }),
    );
    expect(await screen.findByText(ONE_ON_ONES.empty.actions.message)).toBeTruthy();
  });
});

describe('One-on-ones: scheduling', () => {
  it('opens the dialog from its key, defaults to the manager, schedules, and lands on the new meeting with a toast', async () => {
    const made = meeting(1, { cadence: 'weekly' });
    const worker = signedIn(
      {},
      {
        ...on(WS_ORG_ENDPOINTS['API-340'], () => ({ ...ORG_ME, manager: MANAGER })),
        ...on(WS_MEETINGS_ENDPOINTS['API-240'], () => list([])),
        ...on(WS_MEETINGS_ENDPOINTS['API-242'], () => made),
        ...on(WS_MEETINGS_ENDPOINTS['API-243'], () => ({ meeting: made, content: { agenda: [], actions: [], notes: [], previous: null, next: null } })),
      },
    );
    const { router } = await openApp('/one-on-ones', worker);
    await waitSettled();
    await act(() => fireEvent.click(document.querySelector('[data-tour="one-on-ones.primary"]') as HTMLElement));
    const dialog = await screen.findByRole('dialog', { name: ONE_ON_ONES.schedule_dialog.title });
    expect(router.state.location.search).toMatchObject({ schedule: 'new' });
    await waitFor(() => expect((within(dialog).getByRole('combobox', { name: new RegExp(ONE_ON_ONES.schedule_dialog.with) }) as HTMLInputElement).value).toBe('Tech Manager A'));
    expect((within(dialog).getByLabelText(ONE_ON_ONES.schedule_dialog.date) as HTMLInputElement).value).toBe(TODAY);
    await act(() => fireEvent.click(within(dialog).getByRole('button', { name: ONE_ON_ONES.schedule_dialog.submit })));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/one-on-ones/meetings/${made.id}`));
    expect(await screen.findByText(ONE_ON_ONES.schedule_dialog.scheduled)).toBeTruthy();
    expect(worker.requests.find((r) => r.url.endsWith('/meetings') && r.init.method === 'POST')?.body).toEqual({
      participantId: MANAGER.id,
      scheduledOn: TODAY,
      startTime: null,
      cadence: 'none',
    });
  });

  it('asks for a time it can read, next to the field, and sends nothing', async () => {
    const worker = signedIn({}, { ...on(WS_ORG_ENDPOINTS['API-340'], () => ({ ...ORG_ME, manager: MANAGER })), ...on(WS_MEETINGS_ENDPOINTS['API-240'], () => list([])) });
    await openApp('/one-on-ones?schedule=new', worker);
    const dialog = await screen.findByRole('dialog', { name: ONE_ON_ONES.schedule_dialog.title });
    await waitFor(() => expect((within(dialog).getByRole('combobox') as HTMLInputElement).value).toBe('Tech Manager A'));
    act(() => fireEvent.change(within(dialog).getByLabelText(ONE_ON_ONES.schedule_dialog.time), { target: { value: 'half past' } }));
    await act(() => fireEvent.click(within(dialog).getByRole('button', { name: ONE_ON_ONES.schedule_dialog.submit })));
    expect(await within(dialog).findByText(ONE_ON_ONES.schedule_dialog.timeInvalid)).toBeTruthy();
    expect(worker.calls.some((call) => call.startsWith('POST'))).toBe(false);
  });
});

describe('One-on-ones: loading', () => {
  it("shows its skeleton after 300 ms in the page's own boxes, then the page", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = signedIn({}, on(WS_MEETINGS_ENDPOINTS['API-240'], () => ready.then(() => list([meeting(2)]))));
    const { router } = await openApp('/nowhere', worker);
    act(() => {
      void router.navigate({ to: '/one-on-ones' });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]');
    expect(region?.getAttribute('data-skeleton')).toBe('shown');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(ONE_ON_ONES.title);
    expect(region?.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(3);
    expect(region?.querySelectorAll('[data-component="data-table"] [data-loading="true"]').length).toBeGreaterThan(0);
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(250));
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(screen.getByRole('table', { name: ONE_ON_ONES.list.caption.upcoming })).toBeTruthy();
  });

  it('stands the action items tab in with its filters too, so the table does not move when it arrives', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = signedIn(
      {},
      {
        ...on(WS_MEETINGS_ENDPOINTS['API-240'], () => list([])),
        ...on(WS_MEETINGS_ENDPOINTS['API-241'], () => ready.then(() => ({ items: [], hasMore: false }))),
      },
    );
    const { router } = await openApp('/nowhere', worker);
    act(() => {
      void router.navigate({ href: '/one-on-ones?tab=actions&state=done' });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]') as HTMLElement;
    expect(region.getAttribute('data-skeleton')).toBe('shown');
    const filters = within(region).getByRole('group', { name: ONE_ON_ONES.actions.filtersLabel });
    expect(filters.textContent).toContain(ONE_ON_ONES.actions.state.done);
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(250));
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(screen.getByRole('group', { name: ONE_ON_ONES.actions.filtersLabel })).toBeTruthy();
  });
});

describe('One-on-ones: a row is one line, 44 high', () => {
  it("names the other person alone, with the cadence in its own column; their designation is on the meeting's page", async () => {
    const weekly = meeting(3, { startTime: '15:30', cadence: 'fortnightly', open: { talkingPoints: 2, actionItems: 1 } });
    const worker = signedIn(
      {},
      {
        ...on(WS_MEETINGS_ENDPOINTS['API-240'], () => list([weekly])),
        ...on(WS_MEETINGS_ENDPOINTS['API-243'], () => ({ meeting: weekly, content: { agenda: [], actions: [], notes: [], previous: null, next: null } })),
      },
    );
    const { go } = await openApp('/one-on-ones', worker);
    await waitSettled();
    const table = screen.getByRole('table', { name: ONE_ON_ONES.list.caption.upcoming });
    const [row] = expectOneLineRows(table);
    expect(row?.textContent).toContain('Tech Manager A');
    expect(row?.textContent).not.toContain('Engineering manager'); // the designation is not a second line under the name
    // the cadence is a column of its own, as the other facts compared down a list are
    expect(within(table).getAllByRole('columnheader').map((head) => head.textContent)).toContain(ONE_ON_ONES.list.columns.repeats);
    expect(row?.textContent).toContain(ONE_ON_ONES.cadence.fortnightly);
    await go(`/one-on-ones/meetings/${weekly.id}`);
    expect((await screen.findAllByText(/Engineering manager/)).length).toBeGreaterThan(0);
  });

  it('keeps an administrator\'s table of everyone\'s meetings and the action items table to one line each', async () => {
    const hidden = meeting(4, { access: 'admin', open: null, organizer: wsPerson(7, 'Tech Manager B', { designation: 'Head of tech' }), participant: wsPerson(8, 'Tech Engineer B') });
    const owned = { item: { id: fakeId(301), kind: 'action_item' as const, text: 'Action 1', authorId: MANAGER.id, ownerId: MEMBER.id, dueOn: DAY(-1), done: false, ordinal: 1, carriedOver: false, carriedForward: false }, meeting: { id: hidden.id, scheduledOn: hidden.scheduledOn, state: hidden.state, organizer: MANAGER, participant: MEMBER } };
    const worker = signedIn(
      { capabilities: ['workspace.admin'] },
      {
        ...on(WS_MEETINGS_ENDPOINTS['API-240'], ({ query }) => (query.scope === 'everyone' ? list([hidden]) : list([meeting(3)]))),
        ...on(WS_MEETINGS_ENDPOINTS['API-241'], () => ({ items: [owned], hasMore: false })),
      },
    );
    const { go } = await openApp('/one-on-ones', worker);
    await waitSettled();
    await go('/one-on-ones?tab=everyone');
    const everyone = await screen.findByRole('table', { name: ONE_ON_ONES.list.caption.everyone });
    expect(expectOneLineRows(everyone)).toHaveLength(1);
    await go('/one-on-ones?tab=actions&owner=all');
    const actions = await screen.findByRole('table', { name: ONE_ON_ONES.actions.caption });
    // the owner is the viewer: "You" follows the name on the same line; the overdue chip follows the date
    const [row] = expectOneLineRows(actions, { inline: [ONE_ON_ONES.actions.columns.owner, ONE_ON_ONES.actions.columns.due] });
    expect(row?.textContent).toContain(ONE_ON_ONES.actions.you);
    expect(row?.textContent).toContain(ONE_ON_ONES.actions.overdue);
    // with "Owner: Me" every row's owner is the viewer: the filter says it, and the column and its "You" go
    await go('/one-on-ones?tab=actions');
    const mine = await screen.findByRole('table', { name: ONE_ON_ONES.actions.caption });
    expect(within(mine).queryByRole('columnheader', { name: ONE_ON_ONES.actions.columns.owner })).toBeNull();
    expect(within(mine).queryByText(ONE_ON_ONES.actions.you)).toBeNull();
    expect(within(mine).getAllByRole('columnheader').map((header) => header.textContent)).toEqual([ONE_ON_ONES.actions.columns.item, ONE_ON_ONES.actions.columns.due, ONE_ON_ONES.actions.columns.from]);
  });
});
