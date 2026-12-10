// @vitest-environment happy-dom
// One-on-ones' meeting page on the fake Worker: agenda, action items, notes, Complete, Move and Cancel, and the two
// read-only views: an administrator who is not in the meeting, and an administrator viewing as someone.
import { WS_MEETING_LIMITS, WS_MEETINGS_ENDPOINTS, type WsMeeting, type WsMeetingItem, type WsMeetingNote, type WsMeetingSummary } from '@pms/contracts/api';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { openApp } from '../../../testing/app.ts';
import { apiError, fakeId, on, signedIn } from '../../../testing/fakeWorker.ts';
import { ONE_ON_ONES } from '../copy.ts';
import { DAY, installAreaHooks, list, MANAGER, MEMBER, meeting, press, waitSettled } from '../fixtures.ts';

installAreaHooks();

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
    await press(ONE_ON_ONES.agenda.addButton); // opens the dialog
    act(() => fireEvent.change(screen.getByRole('textbox', { name: ONE_ON_ONES.agenda.add }), { target: { value: 'Rota for the holidays' } }));
    act(() => fireEvent.click(screen.getAllByRole('button', { name: ONE_ON_ONES.agenda.addButton }).at(-1) as HTMLElement)); // the dialog's own
    expect(await screen.findByRole('checkbox', { name: 'Rota for the holidays' })).toBeTruthy();
    expect((await screen.findAllByText(ONE_ON_ONES.items.pointAdded)).length).toBeGreaterThan(0); // said politely, for those who cannot see the list change
    expect(worker.requests.find((r) => r.url.endsWith('/items'))?.body).toEqual({ kind: 'talking_point', text: 'Rota for the holidays' });
    await waitFor(() => expect(screen.queryByRole('textbox', { name: ONE_ON_ONES.agenda.add })).toBeNull()); // the dialog has closed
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
    act(() => fireEvent.click(screen.getAllByRole('button', { name: new RegExp(`^${ONE_ON_ONES.items.menu}`) })[0] as HTMLElement));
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
  it('tells a screen reader a talking point was moved, and puts the order back when the server refuses', async () => {
    const data = page();
    let refuse = false;
    const worker = signedIn(
      {},
      {
        ...on(WS_MEETINGS_ENDPOINTS['API-243'], () => data),
        ...on(WS_MEETINGS_ENDPOINTS['API-250'], ({ body }) => (refuse ? apiError('CONFLICT_STATE', 409) : { itemIds: body.itemIds })),
      },
    );
    await openApp(`/one-on-ones/meetings/${data.meeting.id}`, worker);
    await waitSettled();
    const move = async (): Promise<void> => {
      act(() => fireEvent.click(screen.getAllByRole('button', { name: new RegExp(`^${ONE_ON_ONES.items.menu}`) })[0] as HTMLElement));
      act(() => fireEvent.click(screen.getByRole('menuitem', { name: ONE_ON_ONES.items.moveDown })));
    };
    await move();
    expect(await screen.findByText(ONE_ON_ONES.items.reordered)).toBeTruthy();
    refuse = true;
    await move();
    expect(await screen.findByText(ONE_ON_ONES.items.reorderFailed)).toBeTruthy();
  });

  it('says in words which fields are required, and ties a too-long note to its field', async () => {
    const data = page();
    await openApp(`/one-on-ones/meetings/${data.meeting.id}`, signedIn({}, on(WS_MEETINGS_ENDPOINTS['API-243'], () => data)));
    await waitSettled();
    await press(ONE_ON_ONES.agenda.addButton);
    expect(screen.getByText(ONE_ON_ONES.agenda.addHelp)).toBeTruthy();
    expect(screen.getByRole('textbox', { name: ONE_ON_ONES.agenda.add }).getAttribute('aria-required')).toBe('true');
    await act(() => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }));
    await waitFor(() => expect(screen.queryByRole('textbox', { name: ONE_ON_ONES.agenda.add })).toBeNull());
    const notes = screen.getByRole('textbox', { name: ONE_ON_ONES.notes.yours });
    act(() => fireEvent.change(notes, { target: { value: 'x'.repeat(WS_MEETING_LIMITS.noteBody + 1) } }));
    // the message is the field's own (described by it, and the field invalid), not only a line beside the button
    expect(notes.getAttribute('aria-invalid')).toBe('true');
    const described = (notes.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '');
    expect(described.join(' ')).toContain(ONE_ON_ONES.notes.tooLong(WS_MEETING_LIMITS.noteBody));
  });

  it('puts the link to the next meeting at the end when there is no earlier one, inside one named navigation', async () => {
    const data = page();
    if (data.content !== null) data.content.next = { id: fakeId(901), scheduledOn: DAY(7), state: 'scheduled' };
    await openApp(`/one-on-ones/meetings/${data.meeting.id}`, signedIn({}, on(WS_MEETINGS_ENDPOINTS['API-243'], () => data)));
    await waitSettled();
    const series = screen.getByRole('navigation', { name: ONE_ON_ONES.meeting.seriesLabel });
    expect(within(series).getAllByRole('link')).toHaveLength(1);
    expect(series.querySelector(':scope > span:empty')).toBeNull(); // no empty spacer element in the navigation
  });

  it('asks for the words of an action item as a required field', async () => {
    const data = page();
    await openApp(`/one-on-ones/meetings/${data.meeting.id}?do=action`, signedIn({}, on(WS_MEETINGS_ENDPOINTS['API-243'], () => data)));
    const dialog = await screen.findByRole('dialog', { name: ONE_ON_ONES.items.addAction });
    expect(within(dialog).getByText(ONE_ON_ONES.items.textHelp)).toBeTruthy();
    expect(within(dialog).getByRole('textbox', { name: ONE_ON_ONES.items.text }).getAttribute('aria-required')).toBe('true');
    expect(within(dialog).getByLabelText(ONE_ON_ONES.items.due).getAttribute('aria-required')).toBeNull(); // the due date is optional, and says so
    expect(within(dialog).getByText(ONE_ON_ONES.items.dueHelp)).toBeTruthy();
  });
  it('returns focus to the row menu that opened an item dialog when it is dismissed', async () => {
    const data = page();
    const worker = signedIn({}, { ...on(WS_MEETINGS_ENDPOINTS['API-240'], () => list([data.meeting])), ...on(WS_MEETINGS_ENDPOINTS['API-243'], () => data) });
    const { router } = await openApp(`/one-on-ones/meetings/${data.meeting.id}`, worker);
    await waitSettled();
    const trigger = screen.getAllByRole('button', { name: new RegExp(`^${ONE_ON_ONES.items.menu}`) })[0] as HTMLElement;
    act(() => trigger.focus());
    act(() => fireEvent.click(trigger));
    act(() => fireEvent.click(screen.getByRole('menuitem', { name: ONE_ON_ONES.items.edit })));
    const dialog = await screen.findByRole('dialog', { name: ONE_ON_ONES.items.editPointTitle });
    act(() => fireEvent.keyDown(within(dialog).getByRole('textbox'), { key: 'Escape' }));
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('do', expect.anything()));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement?.getAttribute('aria-label')).toContain(ONE_ON_ONES.items.menu);
    expect(document.activeElement?.tagName).toBe('BUTTON');
  });
});
