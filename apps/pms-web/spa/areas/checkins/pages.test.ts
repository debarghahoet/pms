// @vitest-environment happy-dom
// SCR-04 and SCR-05 on the fake Worker's record routes (../../testing/checkins.ts), which follow AG-06's build: the
// start, the draft's drawer over My tasks (its autosave with If-Match, a stale version, the submit that goes to the record,
// discard), the acknowledgement, versions and the amend drawer over the record. The clock is IST's Wed 24 Feb 2027, 10:42.
// Synthetic data only.
import { EntityTag, RecordFull } from '@pms/contracts/api';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { announced, heading, mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { IDS, PEOPLE, checkinWorker, submittedRecord } from '../../testing/checkins.ts';
import { SESSION, apiError, json } from '../../testing/fakeWorker.ts';
import { ACKNOWLEDGE, AMEND, CLOSED, DIALOGS, EDITOR, ERROR_SUMMARY, FORM_ACTIONS, MESSAGES, RECORD, VERSIONS, WRITE } from './copy.ts';

// The area's chunk, imported before the tests: on a busy machine its first import can outlast a findBy's second.
beforeAll(async () => {
  await Promise.all([import('./start/StartPage.tsx'), import('./record/RecordPage.tsx'), import('./drawer/WriteDrawer.tsx'), import('./drawer/WriteForm.tsx'), import('./drawer/AmendDrawer.tsx'), import('./drawer/AmendForm.tsx')]);
});

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(Date.parse('2027-02-24T05:12:00.000Z'));
  mountAnnouncer();
});
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  document.title = '';
  vi.useRealTimers();
});

const RECORD_PATH = `/check-ins/${IDS.record}`;
const START_PATH = `/check-ins/${IDS.assignment}/edit`;
const WRITE_PATH = `/tasks?write=${IDS.record}`;
const AMEND_PATH = `${RECORD_PATH}?amend=${IDS.record}`;
const EDITOR_TITLE = EDITOR.title('Engineer C', 'Tech growth check-ins');
/** The drawer a draft is written in, over My tasks, and the one a shared record is amended in, over the record. */
const writeDrawer = () => screen.findByRole('dialog', { name: WRITE.title });
const amendDrawer = () => screen.findByRole('dialog', { name: AMEND.drawerTitle });

const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => act(() => fireEvent.change(input(label), { target: { value } }));
const press = (name: string, scope: HTMLElement = document.body) => act(() => fireEvent.click(within(scope).getByRole('button', { name })));
/** A long template is shown a part at a time: on to the last part, where the send is. A short one is whole, and this does nothing. */
const toLast = async () => {
  while (screen.queryByRole('button', { name: 'Next' }) !== null) await press('Next');
};
const statusLine = () => within(screen.getByRole('group', { name: FORM_ACTIONS })).getByRole('status').textContent;
const sent = (worker: { requests: Array<{ url: string; init: RequestInit; body: unknown }> }, method: string, path: string) =>
  worker.requests.filter((r) => (r.init.method ?? 'GET') === method && r.url.endsWith(path));
const header = (request: { init: RequestInit } | undefined, name: string) => new Headers(request?.init.headers).get(name);

describe('SCR-04: starting and the draft', () => {
  it("starts the assignment and opens its draft as a drawer over My tasks, from the start's answer, in place of the start's history entry", async () => {
    const worker = checkinWorker({ assignment: 'pending' });
    const { router, history } = await openApp(START_PATH, worker);
    const drawer = await writeDrawer();
    expect(router.state.location.pathname).toBe('/tasks');
    expect(router.state.location.search).toMatchObject({ write: IDS.record });
    expect(history.length).toBe(1);
    expect(within(drawer).getByText(EDITOR_TITLE)).toBeTruthy();
    expect(sent(worker, 'GET', IDS.record)).toEqual([]); // the start's answer was shown: no second, audited read
    expect(header(sent(worker, 'POST', '/start')[0], 'Idempotency-Key')).toBeTruthy();
    // who will see it is one muted line; the record page keeps the whole privacy note
    expect(screen.getByText(/^Seen by you and Engineer C\.$/)).toBeTruthy();
    expect(document.body.textContent).not.toContain('Future managers see only');
    // the form always comes a part at a time, so no part scrolls the drawer: the questions, then the items, then the concern with the date
    expect(within(drawer).getByRole('navigation', { name: EDITOR.stepsLabel })).toBeTruthy();
    expect(within(drawer).queryByRole('button', { name: /^Submit/ })).toBeNull();
    await press('Next');
    const carried = screen.getByRole('radiogroup', { name: 'Pair with QA before release' });
    expect((within(carried).getByRole('radio', { name: EDITOR.itemChoices.open }) as HTMLInputElement).checked).toBe(true); // UX-04
    await press('Next');
    expect(input('Date held (IST)').value).toBe('2027-02-24');
    const concern = screen.getByRole('radiogroup', { name: 'Concern raised?' });
    expect((within(concern).getByRole('radio', { name: EDITOR.concernNo }) as HTMLInputElement).checked).toBe(true);
  });

  it.each([
    ['started', CLOSED.other.title],
    ['not_startable', CLOSED.other.title],
    ['window_closed', CLOSED.window.title],
  ] as const)('a %s assignment does not start: its outcome names the page', async (assignment, title) => {
    await openApp(START_PATH, checkinWorker({ assignment }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(title);
    expect(screen.getByRole('link', { name: EDITOR.back.label }).getAttribute('href')).toBe('/tasks');
    await waitFor(() => expect(document.title).toBe(`${title} · PMS`));
  });

  it('is "Page not found" for an id that is not one', async () => {
    await openApp('/check-ins/not-an-id', checkinWorker());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Page not found');
  });

  it('saves 10 seconds after a change, with If-Match from the version it read and no key, and says when', async () => {
    const worker = checkinWorker();
    await openApp(WRITE_PATH, worker);
    await writeDrawer();
    expect(statusLine()).toBe('');
    type('Pointer 1 of 3', 'Shipped the billing retry fix');
    await act(() => vi.advanceTimersByTimeAsync(9_000));
    expect(worker.state.ifMatch).toEqual([]);
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(worker.state.ifMatch).toEqual([EntityTag.encode(1)]);
    expect(header(sent(worker, 'PUT', '/draft')[0], 'Idempotency-Key')).toBeNull();
    await waitFor(() => expect(statusLine()).toBe('Saved 10:43 IST'));
    type('Pointer 2 of 3', 'Led the design review');
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(worker.state.ifMatch).toEqual([EntityTag.encode(1), EntityTag.encode(2)]); // each save's answer gave the next
  });

  it('lists what stops a submit, in its frame, focuses the summary, and sends nothing', async () => {
    const worker = checkinWorker();
    await openApp(WRITE_PATH, worker);
    await writeDrawer();
    await toLast();
    await press(EDITOR.submit('Engineer C'));
    const summary = screen.getByRole('group', { name: ERROR_SUMMARY });
    expect(document.activeElement).toBe(summary);
    expect(within(summary).getByRole('link', { name: MESSAGES.pointersMin(2) })).toBeTruthy();
    expect(sent(worker, 'POST', '/submit')).toEqual([]);
    act(() => fireEvent.click(within(summary).getByRole('link', { name: MESSAGES.pointersMin(2) })));
    expect(document.activeElement).toBe(input('Pointer 1 of 3'));
  });

  it('submits after saving the change, with the version that save gave, and goes to the record in place of the drawer, focused and announced', async () => {
    const worker = checkinWorker();
    const { router, history } = await openApp(WRITE_PATH, worker);
    await writeDrawer();
    type('Pointer 1 of 3', 'Shipped the billing retry fix');
    type('Pointer 2 of 3', 'Led the design review');
    await toLast();
    await press(EDITOR.submit('Engineer C'));
    const title = RECORD.titleFor('Engineer C', 'Wed 24 Feb 2027');
    const h1 = await heading(title);
    expect(router.state.location.pathname).toBe(RECORD_PATH);
    expect(history.length).toBe(1); // the record took the drawer's entry
    // FormShell saves the change first (UX-11), then the submit sends If-Match from that save's answer
    expect(worker.state.ifMatch).toEqual([EntityTag.encode(1), EntityTag.encode(2)]);
    expect(header(sent(worker, 'POST', '/submit')[0], 'Idempotency-Key')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(h1));
    expect(announced()).toContain(title);
    expect(screen.getByText(RECORD.locked('Wed 24 Feb 2027 10:44 IST'), { exact: false })).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(sent(worker, 'PUT', '/draft')).toHaveLength(1); // nothing saves once it is sent
  });

  it('a stale version reads the record again and asks; "Keep this one" saves over it at once', async () => {
    const worker = checkinWorker();
    await openApp(WRITE_PATH, worker);
    await writeDrawer();
    // another tab saves first
    const other = { recordOn: '2027-02-24', answers: [], actionItems: [], savedAt: '2027-02-24T05:30:00.000Z' };
    worker.state.record = RecordFull.parse({ ...worker.state.record, version: 5, draft: other });
    type('Pointer 1 of 3', 'Mine');
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    const dialog = await screen.findByRole('alertdialog', { name: DIALOGS.conflict.title });
    expect(within(dialog).getByText(DIALOGS.conflict.body('11:00 IST'))).toBeTruthy();
    expect(input('Pointer 1 of 3').value).toBe('Mine'); // the person's text is kept
    await press(DIALOGS.conflict.keep, dialog);
    expect(worker.state.ifMatch).toEqual([EntityTag.encode(1), EntityTag.encode(5)]);
    await waitFor(() => expect(worker.state.record.draft?.answers).toContainEqual({ type: 'pointers', questionId: 'pointers', value: ['Mine'] }));
  });

  it('"Load that version" puts the other tab\'s draft on the page, and saving goes on from its version', async () => {
    const worker = checkinWorker();
    await openApp(WRITE_PATH, worker);
    await writeDrawer();
    const other = {
      recordOn: '2027-02-24',
      answers: [{ type: 'pointers' as const, questionId: 'pointers', value: ['Theirs'] }],
      actionItems: [],
      savedAt: '2027-02-24T05:30:00.000Z',
    };
    worker.state.record = RecordFull.parse({ ...worker.state.record, version: 5, draft: other });
    type('Pointer 1 of 3', 'Mine');
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    await press(DIALOGS.conflict.load, await screen.findByRole('alertdialog', { name: DIALOGS.conflict.title }));
    expect(input('Pointer 1 of 3').value).toBe('Theirs');
    type('Pointer 1 of 3', 'Theirs, then mine');
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(worker.state.ifMatch).toEqual([EntityTag.encode(1), EntityTag.encode(5)]);
  });

  it('read-only mode keeps the draft unsent and holds Submit, saying why', async () => {
    const session = { ...SESSION, person: { ...PEOPLE.manager, status: 'active' as const }, mode: 'read_only' as const };
    const worker = checkinWorker({ answers: { 'GET /api/v1/session': () => json(session) } });
    await openApp(WRITE_PATH, worker);
    await writeDrawer();
    type('Pointer 1 of 3', 'Kept on the page');
    await toLast();
    const submit = screen.getByRole('button', { name: EDITOR.submit('Engineer C') });
    expect(submit.getAttribute('aria-disabled')).toBe('true');
    const reasons = (submit.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent);
    expect(reasons).toContain(EDITOR.readOnly);
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(sent(worker, 'PUT', '/draft')).toEqual([]);
  });

  it('discards only after asking, then closes the drawer over My tasks', async () => {
    const worker = checkinWorker();
    const { router } = await openApp(WRITE_PATH, worker);
    await writeDrawer();
    await press(EDITOR.discard);
    const dialog = screen.getByRole('alertdialog', { name: DIALOGS.discard.title });
    expect(sent(worker, 'DELETE', '/draft')).toEqual([]);
    await press(DIALOGS.discard.discard, dialog);
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('write'));
    expect(router.state.location.pathname).toBe('/tasks');
    expect(header(sent(worker, 'DELETE', '/draft')[0], 'Idempotency-Key')).toBeTruthy();
    expect(worker.state.record.state).toBe('discarded');
  });
});

describe('SCR-04: a session that ends while the draft is open (09 §4.1)', () => {
  const DRAFT = `PUT /api/v1/records/${IDS.record}/draft`;
  const SUBMIT = `POST /api/v1/records/${IDS.record}/submit`;

  it.each([
    ['UNAUTHENTICATED', 'the autosave', '/sign-in'],
    ['SESSION_ENDED', 'the autosave', '/session-ended'],
    ['UNAUTHENTICATED', 'Submit', '/sign-in'],
    ['SESSION_ENDED', 'Submit', '/session-ended'],
  ] as const)('a %s on %s goes to %s once, with the record to come back to, and writes nothing more', async (code, write, path) => {
    const ends = write === 'Submit' ? SUBMIT : DRAFT;
    let ended = false;
    const worker = checkinWorker({
      answers: {
        'GET /api/v1/session': () => (ended ? apiError(code, 401) : json({ ...SESSION, person: { ...PEOPLE.manager, status: 'active' } })),
        [ends]: () => {
          ended = true;
          return apiError(code, 401);
        },
      },
    });
    const { router, history } = await openApp(WRITE_PATH, worker);
    await writeDrawer();
    type('Pointer 1 of 3', 'Shipped the billing retry fix');
    type('Pointer 2 of 3', 'Led the design review');
    if (ends === SUBMIT) {
      await toLast();
      await press(EDITOR.submit('Engineer C'));
    }
    else await act(() => vi.advanceTimersByTimeAsync(10_000));
    await waitFor(() => expect(router.state.location.pathname).toBe(path));
    await act(() => vi.advanceTimersByTimeAsync(60_000)); // an autosave's interval and more
    expect(router.state.location.search).toEqual({ return: WRITE_PATH });
    expect(history.length).toBe(1);
    expect(worker.system.getSnapshot().session).toBeNull();
    // after the 401, only the save FormShell makes as the form leaves with a change unsaved (UX-11), refused too; a
    // refused submit leaves none, since it saved the change first
    expect(worker.calls.slice(worker.calls.indexOf(ends) + 1)).toEqual(ends === DRAFT ? [DRAFT] : []);
  });
});

describe('SCR-05: the record and its acknowledgement', () => {
  it('the subject acknowledges with a note: the panel confirms it, focused and announced', async () => {
    const worker = checkinWorker({ viewer: PEOPLE.subject, record: submittedRecord() });
    await openApp(RECORD_PATH, worker);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(RECORD.title('Wed 24 Feb 2027'));
    expect(screen.getByText(ACKNOWLEDGE.due('Wed 3 Mar 2027', 7))).toBeTruthy();
    expect(screen.queryByRole('link', { name: RECORD.amend })).toBeNull();
    await press(ACKNOWLEDGE.addNote);
    type(ACKNOWLEDGE.noteLabel, 'Agreed on the QA pairing');
    await press(ACKNOWLEDGE.button);
    const done = ACKNOWLEDGE.done('Wed 24 Feb 2027', true);
    const confirmation = await screen.findByText(done, { selector: 'p' }); // the announcer says it too
    await waitFor(() => expect(document.activeElement).toBe(confirmation));
    expect(announced()).toContain(done);
    expect(sent(worker, 'POST', '/acknowledge')[0]?.body).toEqual({ note: 'Agreed on the QA pairing' });
  });

  it('the author reads it locked, with Amend and the versions', async () => {
    await openApp(RECORD_PATH, checkinWorker({ record: submittedRecord() }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(RECORD.titleFor('Engineer C', 'Wed 24 Feb 2027'));
    expect(screen.getByRole('link', { name: RECORD.amend }).getAttribute('href')).toBe(AMEND_PATH);
    expect(screen.getByText(VERSIONS.entry(1, false, 'Wed 24 Feb 2027 16:40 IST', RECORD.by('you')), { exact: false })).toBeTruthy();
    expect(screen.getByText(ACKNOWLEDGE.awaitingOther('Engineer C'))).toBeTruthy();
    expect(screen.getByText(/Pair with QA before release \(done\)/)).toBeTruthy();
  });

  it('a metadata reader sees that it exists, not what it says', async () => {
    await openApp(RECORD_PATH, checkinWorker({ viewer: PEOPLE.departmentHead, record: submittedRecord() }));
    expect(screen.getByText(RECORD.metadataOnly)).toBeTruthy();
    expect(screen.queryByText(/billing retry/)).toBeNull();
  });

  it('amends with a reason: asked for first, then a new version, shown', async () => {
    const worker = checkinWorker({ record: submittedRecord() });
    const { router } = await openApp(AMEND_PATH, worker);
    const drawer = await amendDrawer();
    expect(within(drawer).getByText(AMEND.title('Engineer C'))).toBeTruthy();
    expect(document.querySelector('main h1')?.textContent).toBe(RECORD.titleFor('Engineer C', 'Wed 24 Feb 2027')); // the record is behind it
    await toLast();
    await press(AMEND.submit('Engineer C'));
    expect(within(screen.getByRole('group', { name: ERROR_SUMMARY })).getByRole('link', { name: MESSAGES.reasonMissing })).toBeTruthy();
    act(() => fireEvent.click(screen.getByRole('radio', { name: AMEND.reasons.correction })));
    await press(AMEND.submit('Engineer C'));
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('amend'));
    expect(router.state.location.pathname).toBe(RECORD_PATH);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: AMEND.drawerTitle })).toBeNull());
    expect(sent(worker, 'POST', '/amend')[0]?.body).toMatchObject({ reasonCode: 'correction' });
    const summary = screen.getByRole('group', { name: RECORD.summary });
    expect(summary.textContent).toContain('You'); // written by
    expect(summary.textContent).toContain(`${RECORD.versionLabel}2`);
    expect(sent(worker, 'GET', IDS.record)).toHaveLength(1); // the amend's answer was shown: no read after it
  });
});
