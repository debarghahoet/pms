// @vitest-environment happy-dom
// One-on-ones on the fake Worker: the list (figures, tabs, empty, failed), the schedule dialog, the meeting page (agenda,
// action items, notes, Complete), and the two read-only views: an administrator who is not in the meeting, and an
// administrator viewing as someone. Every person is a role label.
import {
  WS_MEETINGS_ENDPOINTS,
  WS_ORG_ENDPOINTS,
  type WsMeeting,
  type WsMeetingActionRow,
  type WsMeetingFigures,
  type WsMeetingItem,
  type WsMeetingList,
  type WsMeetingNote,
  type WsMeetingSummary,
} from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../../../packages/ui/src/testing/documentInstanceof.ts';
import { istToday } from '../../format.ts';
import { PAGE_STATES } from '../../shared/copy.ts';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { ORG_ME, SESSION, apiError, fakeId, on, signedIn, wsPerson } from '../../testing/fakeWorker.ts';
import { ONE_ON_ONES } from './copy.ts';

beforeAll(async () => {
  await import('./pages.tsx');
});
beforeEach(() => {
  mountAnnouncer();
});
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  toast.clear();
  document.title = '';
  vi.useRealTimers();
});

const TODAY = istToday();
const MEMBER = { id: SESSION.person.id, displayName: SESSION.person.displayName, designation: null, department: null };
const MANAGER = wsPerson(1, 'Tech Manager A', { designation: 'Engineering manager' });
const DAY = (offset: number): string => new Date(Date.parse(`${TODAY}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);

const meeting = (n: number, more: Partial<WsMeetingSummary> = {}): WsMeetingSummary => ({
  id: fakeId(100 + n),
  organizer: MANAGER,
  participant: MEMBER,
  scheduledOn: DAY(n),
  startTime: null,
  cadence: 'none',
  state: 'scheduled',
  completedAt: null,
  access: 'participant',
  open: { talkingPoints: 0, actionItems: 0 },
  ...more,
});

const FIGURES: WsMeetingFigures = { next: null, upcoming: 0, openActionItems: 0, overdueActionItems: 0, completedLast30: 0, completedPrevious30: 0 };
const list = (items: WsMeetingSummary[], figures: Partial<WsMeetingFigures> = {}): WsMeetingList => ({
  items,
  hasMore: false,
  figures: { ...FIGURES, upcoming: items.length, ...figures },
});

const reads = (worker: { calls: string[] }, path = 'GET /api/v1/one-on-ones') => worker.calls.filter((call) => call.startsWith(path));
const press = (name: string | RegExp) => act(() => fireEvent.click(screen.getByRole('button', { name })));
const waitSettled = () => waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());

describe('One-on-ones: the list', () => {
  const next = meeting(3, { startTime: '15:30', open: { talkingPoints: 2, actionItems: 1 } });
  const answers = (items: WsMeetingSummary[], figures: Partial<WsMeetingFigures> = {}) =>
    on(WS_MEETINGS_ENDPOINTS['API-240'], ({ query }) => (query.view === 'past' ? list([meeting(-5, { state: 'completed' })], figures) : list(items, figures)));

  it('leads with three figures and their comparison, then the upcoming meetings, each a link to its page', async () => {
    const worker = signedIn({}, answers([next], { next, openActionItems: 3, overdueActionItems: 1, completedLast30: 4, completedPrevious30: 2 }));
    await openApp('/one-on-ones', worker);
    await waitSettled();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(ONE_ON_ONES.title);
    expect(document.title).toBe('One-on-ones · PMS');
    // the figures: each with its comparison
    expect(screen.getByRole('group', { name: ONE_ON_ONES.tiles.next }).textContent).toContain(ONE_ON_ONES.tiles.inDays(3));
    expect(screen.getByRole('group', { name: ONE_ON_ONES.tiles.next }).textContent).toContain('With Tech Manager A');
    expect(screen.getByRole('group', { name: ONE_ON_ONES.tiles.actions }).textContent).toContain(ONE_ON_ONES.tiles.overdue(1));
    expect(screen.getByRole('group', { name: ONE_ON_ONES.tiles.completed }).textContent).toContain('+2');
    // each figure opens what it counts
    expect(screen.getByRole('link', { name: ONE_ON_ONES.tiles.showActions }).getAttribute('href')).toBe('/one-on-ones?tab=actions');
    expect(screen.getByRole('link', { name: ONE_ON_ONES.tiles.openNext }).getAttribute('href')).toBe(`/one-on-ones/meetings/${next.id}`);
    expect(screen.getByRole('link', { name: ONE_ON_ONES.tiles.showPast }).getAttribute('href')).toBe('/one-on-ones?tab=past');
    // the tabs, with their counts; no tab of everyone's meetings for someone who is not an administrator
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Upcoming1', 'Past', 'My action items3']);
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
    expect(screen.getByRole('heading', { level: 3, name: ONE_ON_ONES.empty.upcoming.title })).toBeTruthy();
    expect(screen.getByRole('group', { name: ONE_ON_ONES.tiles.next }).textContent).toContain(ONE_ON_ONES.tiles.nextNone);
    expect(screen.getByRole('group', { name: ONE_ON_ONES.tiles.completed }).textContent).toContain(ONE_ON_ONES.tiles.noEarlier);
    expect(screen.getAllByRole('button', { name: ONE_ON_ONES.schedule }).length).toBeGreaterThan(0);
  });

  it('says it could not load, and its button reads again', async () => {
    let up = false;
    const worker = signedIn({}, on(WS_MEETINGS_ENDPOINTS['API-240'], () => (up ? list([next]) : apiError('INTERNAL', 500))));
    await openApp('/one-on-ones', worker);
    expect(await screen.findByText(ONE_ON_ONES.failed)).toBeTruthy();
    up = true;
    await press(PAGE_STATES.reload);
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
    expect(await screen.findByText(ONE_ON_ONES.empty.actions.body)).toBeTruthy();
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

describe('One-on-ones: the meeting page', () => {
  const agenda = (n: number, more: Partial<WsMeetingItem> = {}): WsMeetingItem => ({
    id: fakeId(200 + n),
    kind: 'talking_point',
    text: `Point ${n}`,
    authorId: MEMBER.id,
    ownerId: null,
    dueOn: null,
    done: false,
    ordinal: n,
    carriedOver: false,
    carriedForward: false,
    ...more,
  });
  const note = (n: number, visibility: 'shared' | 'private', authorId: string, body: string): WsMeetingNote => ({ id: fakeId(400 + n), authorId, visibility, body, updatedAt: '2026-12-09T05:30:00.000Z' });

  const page = (more: Partial<WsMeetingSummary> = {}): WsMeeting => ({
    meeting: meeting(0, { open: { talkingPoints: 2, actionItems: 1 }, ...more }),
    content: {
      agenda: [agenda(1), agenda(2, { authorId: MANAGER.id, done: true })],
      actions: [{ ...agenda(3), kind: 'action_item', text: 'Share the framework', ownerId: MEMBER.id, dueOn: DAY(2), authorId: MANAGER.id }],
      notes: [note(1, 'shared', MANAGER.id, 'Agreed to revisit.'), note(2, 'private', MEMBER.id, 'My own private thought.')],
      previous: null,
      next: null,
    },
  });

  it('shows the agenda with progress, the action items, shared notes and the private note of its author', async () => {
    const data = page();
    await openApp(`/one-on-ones/meetings/${data.meeting.id}`, signedIn({}, on(WS_MEETINGS_ENDPOINTS['API-243'], () => data)));
    await waitSettled();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('1:1 with Tech Manager A');
    expect(screen.getByRole('checkbox', { name: 'Point 1' })).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: 'Point 2' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole('progressbar', { name: ONE_ON_ONES.agenda.progress }).getAttribute('aria-valuetext')).toBe(ONE_ON_ONES.agenda.covered(1, 2));
    expect(screen.getByText('Share the framework')).toBeTruthy();
    expect(screen.getByText('Agreed to revisit.')).toBeTruthy();
    expect(screen.getByText('My own private thought.')).toBeTruthy();
    expect(screen.getByRole('button', { name: ONE_ON_ONES.meeting.complete })).toBeTruthy();
  });

  it('adds a talking point and shows it after the page has been read again', async () => {
    const data = page();
    const worker = signedIn(
      {},
      {
        ...on(WS_MEETINGS_ENDPOINTS['API-243'], () => data),
        ...on(WS_MEETINGS_ENDPOINTS['API-247'], ({ body }) => {
          const item = agenda(9, { text: body.text });
          data.content?.agenda.push(item);
          return item;
        }),
      },
    );
    await openApp(`/one-on-ones/meetings/${data.meeting.id}`, worker);
    await waitSettled();
    act(() => fireEvent.change(screen.getByRole('textbox', { name: ONE_ON_ONES.agenda.add }), { target: { value: 'Rota for the holidays' } }));
    await press(ONE_ON_ONES.agenda.addButton);
    expect(await screen.findByRole('checkbox', { name: 'Rota for the holidays' })).toBeTruthy();
    expect(worker.requests.find((r) => r.url.endsWith('/items'))?.body).toEqual({ kind: 'talking_point', text: 'Rota for the holidays' });
    expect((screen.getByRole('textbox', { name: ONE_ON_ONES.agenda.add }) as HTMLInputElement).value).toBe('');
  });

  it('asks before completing, says what moves on, and toasts the next step', async () => {
    const data = page({ cadence: 'weekly' });
    const worker = signedIn(
      {},
      {
        ...on(WS_MEETINGS_ENDPOINTS['API-243'], () => data),
        ...on(WS_MEETINGS_ENDPOINTS['API-246'], () => {
          data.meeting = { ...data.meeting, state: 'completed' };
          return { changed: 1, next: { id: fakeId(900), scheduledOn: DAY(7), state: 'scheduled' as const }, carried: { talkingPoints: 1, actionItems: 1 } };
        }),
      },
    );
    const { router } = await openApp(`/one-on-ones/meetings/${data.meeting.id}`, worker);
    await waitSettled();
    await press(ONE_ON_ONES.meeting.complete);
    const dialog = await screen.findByRole('alertdialog', { name: ONE_ON_ONES.completeDialog.title });
    expect(router.state.location.search).toMatchObject({ do: 'complete' });
    expect(dialog.textContent).toContain('2 unfinished talking points and 1 open action item move to the next meeting in the series');
    await act(() => fireEvent.click(within(dialog).getByRole('button', { name: ONE_ON_ONES.completeDialog.submit })));
    expect(await screen.findByText(ONE_ON_ONES.completeDialog.completed)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('button', { name: ONE_ON_ONES.meeting.complete })).toBeNull()); // completed: no longer asks
    expect(worker.calls).toContain(`POST /api/v1/one-on-ones/meetings/${data.meeting.id}/complete`);
  });

  it('asks whether a change to a repeating meeting is for this one or the rest of the series', async () => {
    const data = page({ cadence: 'fortnightly' });
    const worker = signedIn({}, on(WS_MEETINGS_ENDPOINTS['API-243'], () => data));
    await openApp(`/one-on-ones/meetings/${data.meeting.id}?do=cancel`, worker);
    const dialog = await screen.findByRole('alertdialog', { name: ONE_ON_ONES.cancelDialog.title });
    expect(within(dialog).getByRole('radio', { name: ONE_ON_ONES.cancelDialog.thisOnly })).toBeTruthy();
    expect(within(dialog).getByRole('radio', { name: ONE_ON_ONES.cancelDialog.following })).toBeTruthy();
  });

  it('asks before removing an item from its own address, and opens nothing for an item that is not the person’s to remove', async () => {
    const data = page();
    const worker = signedIn(
      {},
      {
        ...on(WS_MEETINGS_ENDPOINTS['API-243'], () => data),
        ...on(WS_MEETINGS_ENDPOINTS['API-249'], ({ params }) => {
          if (data.content !== null) data.content.agenda = data.content.agenda.filter((item) => item.id !== params.itemId);
          return { id: params.itemId };
        }),
      },
    );
    // Point 2 is the manager's: its address opens nothing
    const { go } = await openApp(`/one-on-ones/meetings/${data.meeting.id}?do=remove:${fakeId(202)}`, worker);
    await waitSettled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    // Point 1 is the person's own
    await go(`/one-on-ones/meetings/${data.meeting.id}?do=remove:${fakeId(201)}`);
    const dialog = await screen.findByRole('alertdialog', { name: ONE_ON_ONES.items.removeTitle('Point 1') });
    act(() => fireEvent.click(within(dialog).getByRole('button', { name: ONE_ON_ONES.items.removeConfirm })));
    expect(await screen.findByText(ONE_ON_ONES.items.removed)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('checkbox', { name: 'Point 1' })).toBeNull());
    expect(worker.calls).toContain(`POST /api/v1/one-on-ones/meetings/${data.meeting.id}/items/${fakeId(201)}/delete`);
    await waitFor(() => expect(screen.queryByRole('alertdialog', { name: ONE_ON_ONES.items.removeTitle('Point 1') })).toBeNull());
  });

  it('removes an item from its menu and stays on the meeting, with the dialog closed', async () => {
    const data = page();
    const worker = signedIn(
      {},
      {
        ...on(WS_MEETINGS_ENDPOINTS['API-240'], () => list([data.meeting])),
        ...on(WS_MEETINGS_ENDPOINTS['API-243'], () => data),
        ...on(WS_MEETINGS_ENDPOINTS['API-249'], ({ params }) => {
          if (data.content !== null) data.content.agenda = data.content.agenda.filter((item) => item.id !== params.itemId);
          return { id: params.itemId };
        }),
      },
    );
    const { go, router } = await openApp('/one-on-ones', worker);
    await waitSettled();
    await go(`/one-on-ones/meetings/${data.meeting.id}`);
    await waitSettled();
    // Point 1's menu is the first of the agenda's
    act(() => fireEvent.click(screen.getAllByRole('button', { name: ONE_ON_ONES.items.menu })[0] as HTMLElement));
    act(() => fireEvent.click(screen.getByRole('menuitem', { name: ONE_ON_ONES.items.remove })));
    const dialog = await screen.findByRole('alertdialog', { name: ONE_ON_ONES.items.removeTitle('Point 1') });
    expect(router.state.location.search).toMatchObject({ do: `remove:${fakeId(201)}` });
    act(() => fireEvent.click(within(dialog).getByRole('button', { name: ONE_ON_ONES.items.removeConfirm })));
    expect(await screen.findByText(ONE_ON_ONES.items.removed)).toBeTruthy();
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('do', expect.anything()));
    expect(router.state.location.pathname).toBe(`/one-on-ones/meetings/${data.meeting.id}`);
    expect(screen.queryByRole('checkbox', { name: 'Point 1' })).toBeNull();
  });

  it('shows an item that moved on to the next meeting as history, with nothing to tick', async () => {
    const data = page({ state: 'completed', open: { talkingPoints: 0, actionItems: 0 } });
    if (data.content !== null) data.content.actions = data.content.actions.map((item) => ({ ...item, carriedForward: true }));
    await openApp(`/one-on-ones/meetings/${data.meeting.id}?do=item:${fakeId(203)}`, signedIn({}, on(WS_MEETINGS_ENDPOINTS['API-243'], () => data)));
    await waitSettled();
    expect(screen.getByText('Share the framework')).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Share the framework' })).toBeNull();
    expect(screen.getAllByText(ONE_ON_ONES.agenda.movedOn).length).toBeGreaterThan(0);
    expect(screen.queryByRole('dialog')).toBeNull(); // its edit address opens nothing either
  });

  it('keeps the open action items of a cancelled meeting tickable, and takes no new ones', async () => {
    const data = page({ state: 'cancelled' });
    await openApp(`/one-on-ones/meetings/${data.meeting.id}?do=action`, signedIn({}, on(WS_MEETINGS_ENDPOINTS['API-243'], () => data)));
    await waitSettled();
    expect(screen.getByRole('checkbox', { name: 'Share the framework' })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Point 1' })).toBeNull(); // the agenda is closed
    expect(screen.queryByRole('button', { name: ONE_ON_ONES.items.addAction })).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows an administrator who is not in the meeting its header and a line saying why that is all', async () => {
    const data: WsMeeting = { meeting: meeting(0, { access: 'admin', open: null }), content: null };
    await openApp(`/one-on-ones/meetings/${data.meeting.id}`, signedIn({ capabilities: ['workspace.admin'] }, on(WS_MEETINGS_ENDPOINTS['API-243'], () => data)));
    expect(await screen.findByText(ONE_ON_ONES.meeting.adminLocked)).toBeTruthy();
    expect(screen.queryByRole('button', { name: ONE_ON_ONES.meeting.complete })).toBeNull();
    expect(screen.queryByText(ONE_ON_ONES.agenda.title)).toBeNull();
  });

  it('is view only while an administrator views as someone: writes off, private notes not shown', async () => {
    const data = page();
    if (data.content !== null) data.content.notes = [note(1, 'shared', MANAGER.id, 'Agreed to revisit.')]; // what the server returns to a viewer
    await openApp(
      `/one-on-ones/meetings/${data.meeting.id}`,
      signedIn({ viewingAs: { displayName: 'HR Admin A', startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 1_800_000).toISOString() } }, on(WS_MEETINGS_ENDPOINTS['API-243'], () => data)),
    );
    await waitSettled();
    expect(screen.getByRole('button', { name: ONE_ON_ONES.meeting.complete }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.queryByRole('textbox', { name: ONE_ON_ONES.agenda.add })).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByText(ONE_ON_ONES.meeting.privateHidden)).toBeTruthy();
    expect(screen.getByText('Agreed to revisit.')).toBeTruthy();
  });

  it('says it could not load a meeting, and a meeting nobody may know of is not found', async () => {
    await openApp(`/one-on-ones/meetings/${fakeId(500)}`, signedIn({}, on(WS_MEETINGS_ENDPOINTS['API-243'], () => apiError('NOT_FOUND', 404))));
    expect(await screen.findByText(/not found/i)).toBeTruthy();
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
    const { router } = await openApp('/me', worker);
    act(() => {
      void router.navigate({ to: '/one-on-ones' });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]');
    expect(region?.getAttribute('data-skeleton')).toBe('shown');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(ONE_ON_ONES.title);
    expect(region?.querySelectorAll('[data-component="stat-tile"]')).toHaveLength(3);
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
    const { router } = await openApp('/me', worker);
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
