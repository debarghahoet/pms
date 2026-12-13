// @vitest-environment happy-dom
// The check-in drawers (write: `?write=` over My tasks; amend: `?amend=` over the record): they open from their address and the old routes
// go there, focus goes in and back to the opener, a reopened draft is read afresh, the skeleton is the loaded drawer's box, a long template
// comes in steps, and the drawer asks again what the old pages' loaders asked. The clock is IST's Wed 24 Feb 2027, 10:42.
import type { RecordFull } from '@pms/contracts/api';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../../testing/app.ts';
import { IDS, PEOPLE, TECH_FORM, checkinWorker, startedRecord, submittedRecord } from '../../../testing/checkins.ts';
import { drawerBox } from '../../../testing/drawerBox.ts';
import { AMEND, EDITOR, ERROR_SUMMARY, MESSAGES, RECORD, WRITE } from '../copy.ts';
import { SHORT_FORM } from '../../_kit/StepBody.tsx';

beforeAll(async () => {
  await Promise.all([import('../record/RecordPage.tsx'), import('./WriteDrawer.tsx'), import('./WriteForm.tsx'), import('./AmendDrawer.tsx'), import('./AmendForm.tsx')]);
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
const WRITE_PATH = `/tasks?write=${IDS.record}`;
const AMEND_PATH = `${RECORD_PATH}?amend=${IDS.record}`;
const writeDrawer = () => screen.findByRole('dialog', { name: WRITE.title });
const amendDrawer = () => screen.findByRole('dialog', { name: AMEND.drawerTitle });
const reads = (worker: { calls: string[] }) => worker.calls.filter((call) => call === `GET /api/v1/records/${IDS.record}`).length;
const type = (label: string, value: string) => act(() => fireEvent.change(screen.getByLabelText(label), { target: { value } }));
const press = (name: string) => act(() => fireEvent.click(screen.getByRole('button', { name })));

/** The monthly form with more questions than a drawer shows whole: the template of a long check-in. */
const LONG: RecordFull = startedRecord({
  form: {
    ...TECH_FORM,
    questions: [
      ...TECH_FORM.questions.slice(0, 2),
      { type: 'text', id: 'wins', label: 'Wins this month', required: false, maxChars: 400 },
      { type: 'text', id: 'blockers', label: 'Blockers', required: false, maxChars: 400 },
      ...TECH_FORM.questions.slice(2),
    ],
  },
});

describe('the write drawer: its address', () => {
  it('opens from `?write=` over My tasks, and the page behind stays as it is, in the same address', async () => {
    const worker = checkinWorker();
    const { router } = await openApp(WRITE_PATH, worker);
    const drawer = await writeDrawer();
    expect(drawerBox(drawer)).toMatchObject({ size: 'lg', scrollAreas: 1, footer: { bar: true, position: 'drawer', status: true } });
    expect(router.state.location.pathname).toBe('/tasks');
    expect(document.querySelector('main h1')?.textContent).toBe('My tasks');
    expect(reads(worker)).toBe(1);
  });

  it('a draft’s own record address, and the old start address, both go to it in place of their own history entry', async () => {
    const draft = await openApp(RECORD_PATH, checkinWorker());
    await writeDrawer();
    expect([draft.router.state.location.pathname, draft.router.state.location.search, draft.history.length]).toEqual(['/tasks', { write: IDS.record }, 1]);
    cleanup();
    const worker = checkinWorker({ assignment: 'pending' });
    const start = await openApp(`/check-ins/${IDS.assignment}/edit`, worker);
    await writeDrawer();
    expect([start.router.state.location.pathname, start.history.length]).toEqual(['/tasks', 1]);
    expect(worker.calls.filter((call) => call.startsWith('POST') && call.endsWith('/start'))).toHaveLength(1); // the start wrote once, and the drawer read nothing more
    expect(reads(worker)).toBe(0);
  });

  it('is not a draft that is someone else’s or already shared: it says so, or goes to the record', async () => {
    // not found for this person (the API refuses it)
    await openApp(WRITE_PATH, checkinWorker({ viewer: PEOPLE.delegate }));
    const drawer = await writeDrawer();
    expect(await within(drawer).findByText(WRITE.missing)).toBeTruthy();
    expect(within(drawer).queryByRole('textbox')).toBeNull();
    cleanup();
    // seen by a person who may only know it exists: it is a shared record, so they go to its page, which says what they may see
    const known = await openApp(WRITE_PATH, checkinWorker({ viewer: PEOPLE.departmentHead, record: submittedRecord() }));
    await waitFor(() => expect(known.router.state.location.pathname).toBe(RECORD_PATH));
    expect(await screen.findByText(RECORD.metadataOnly)).toBeTruthy();
    cleanup();
    // shared since (another tab): the drawer goes to the record
    const shared = checkinWorker({ record: submittedRecord() });
    const { router } = await openApp(WRITE_PATH, shared);
    await waitFor(() => expect(router.state.location.pathname).toBe(RECORD_PATH));
    await screen.findByText(RECORD.locked('Wed 24 Feb 2027 16:40 IST'), { exact: false });
    expect(reads(shared)).toBe(1); // the drawer's read is the record page's: no second, audited read
  });
});

describe('the write drawer: focus, and what it reads', () => {
  it('moves focus into the drawer when it opens and back to the draft’s link on My tasks when it closes', async () => {
    const { router } = await openApp('/tasks', checkinWorker());
    await waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());
    const opener = screen.getByRole('link', { name: (name) => name.startsWith('Hold the check-in with Engineer C') });
    expect(opener.getAttribute('href')).toBe(WRITE_PATH);
    act(() => opener.focus());
    // the app's links navigate through React Aria's router provider, which these tests do not mount: the press goes to the router as it would
    await act(() => router.navigate({ href: opener.getAttribute('href') ?? '' }));
    const drawer = await writeDrawer();
    await waitFor(() => expect(drawer.contains(document.activeElement)).toBe(true));
    await within(drawer).findByRole('group', { name: 'Form actions' });
    await act(() => fireEvent.keyDown(drawer, { key: 'Escape' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: WRITE.title })).toBeNull());
    expect(router.state.location.search).not.toHaveProperty('write');
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('reads the draft afresh each time it opens: what was typed and saved is there, with the version it saved, and no stale conflict', async () => {
    const worker = checkinWorker();
    const { router } = await openApp(WRITE_PATH, worker);
    await writeDrawer();
    type('Pointer 1 of 3', 'Shipped the billing retry fix');
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    await waitFor(() => expect(worker.state.record.draft?.answers).toBeTruthy());
    await act(() => fireEvent.keyDown(screen.getByRole('dialog', { name: WRITE.title }), { key: 'Escape' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: WRITE.title })).toBeNull());
    await act(() => router.navigate({ href: WRITE_PATH }));
    await writeDrawer();
    await waitFor(() => expect((screen.getByLabelText('Pointer 1 of 3') as HTMLInputElement).value).toBe('Shipped the billing retry fix'));
    expect(reads(worker)).toBe(2); // each opening reads once
    type('Pointer 2 of 3', 'Led the design review');
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(screen.queryByRole('alertdialog')).toBeNull(); // the save went with the version the read gave
    expect(worker.state.ifMatch.at(-1)).not.toBeNull();
  });

  it('saves a changed draft at once when the drawer is closed, without waiting for the 10 seconds', async () => {
    const worker = checkinWorker();
    await openApp(WRITE_PATH, worker);
    const drawer = await writeDrawer();
    type('Pointer 1 of 3', 'Shipped the billing retry fix');
    expect(worker.calls.some((call) => call.startsWith('PUT'))).toBe(false);
    await act(() => fireEvent.keyDown(drawer, { key: 'Escape' }));
    await waitFor(() => expect(worker.calls.some((call) => call.startsWith('PUT') && call.endsWith('/draft'))).toBe(true));
    expect(worker.state.record.draft?.answers).toContainEqual({ type: 'pointers', questionId: 'pointers', value: ['Shipped the billing retry fix'] });
  });

  it('is the same box while the draft loads as when it has loaded: panel, one scrolling body, and the footer with its save line and buttons', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const worker = checkinWorker({
      answers: {
        [`GET /api/v1/records/${IDS.record}`]: async () => {
          await held;
          return new Response(JSON.stringify(startedRecord()), { status: 200, headers: { 'Content-Type': 'application/json', ETag: '"1"' } });
        },
      },
    });
    await openApp(WRITE_PATH, worker);
    const drawer = await writeDrawer();
    expect(drawer.querySelector('[data-part="drawer-pending"]')).toBeTruthy();
    const loading = drawerBox(drawer);
    expect(within(drawer).getByRole('button', { name: EDITOR.discard }).getAttribute('aria-disabled')).toBe('true');
    await act(async () => release());
    await within(drawer).findByLabelText('Pointer 1 of 3');
    expect(drawer.querySelector('[data-part="drawer-pending"]')).toBeNull();
    // the same boxes; the footer gains Previous and Next when the form is in, in its row, which is a button high either way
    const loaded = drawerBox(drawer);
    expect({ ...loaded, footer: { ...loaded.footer, buttons: 0 } }).toEqual({ ...loading, footer: { ...loading.footer, buttons: 0 } });
    // loading: Discard only. Loaded: Discard, Previous and Next, the send waiting hidden in Next's slot until the last part
    expect(loading).toMatchObject({ size: 'lg', scrollAreas: 1, footer: { bar: true, position: 'drawer', status: true, buttons: 1 } });
    expect(loaded.footer.buttons).toBe(3);
  });
});

describe('the write drawer: a long template', () => {
  it('comes a part at a time, with the send on the last, and a send with a gap goes back to the part that has it', async () => {
    expect(SHORT_FORM).toBe(4); // the line between short and long: this template has more parts than that
    const worker = checkinWorker({ record: LONG });
    await openApp(WRITE_PATH, worker);
    const drawer = await writeDrawer();
    expect(within(drawer).getByRole('navigation', { name: EDITOR.stepsLabel })).toBeTruthy();
    expect(within(drawer).queryByRole('button', { name: EDITOR.submit('Engineer C') })).toBeNull();
    for (let guard = 0; guard < 8 && screen.queryByRole('button', { name: 'Next' }) !== null; guard++) await press('Next');
    await press(EDITOR.submit('Engineer C'));
    const summary = await within(drawer).findByRole('group', { name: ERROR_SUMMARY });
    expect(within(summary).getByRole('link', { name: MESSAGES.pointersMin(2) })).toBeTruthy();
    await waitFor(() => expect(within(drawer).getByLabelText('Pointer 1 of 3')).toBeTruthy()); // back on the part with the gap
    expect(worker.calls.some((call) => call.startsWith('POST') && call.endsWith('/submit'))).toBe(false);
  });
});

describe('the amend drawer', () => {
  it('opens from `?amend=` over the record, which stays as it is, and the old amend address goes there in place of its own entry', async () => {
    const { router } = await openApp(AMEND_PATH, checkinWorker({ record: submittedRecord() }));
    const drawer = await amendDrawer();
    expect(drawerBox(drawer)).toMatchObject({ size: 'lg', scrollAreas: 1, footer: { bar: true, position: 'drawer' } });
    expect(router.state.location.pathname).toBe(RECORD_PATH);
    expect(document.querySelector('main h1')?.textContent).toBe(RECORD.titleFor('Engineer C', 'Wed 24 Feb 2027'));
    cleanup();
    const old = await openApp(`${RECORD_PATH}/amend`, checkinWorker({ record: submittedRecord() }));
    await amendDrawer();
    expect([old.router.state.location.pathname, old.router.state.location.search, old.history.length]).toEqual([RECORD_PATH, { amend: IDS.record }, 1]);
  });

  it('moves focus into the drawer and back to the Amend link, and Cancel closes it', async () => {
    const { router } = await openApp(RECORD_PATH, checkinWorker({ record: submittedRecord() }));
    const opener = await screen.findByRole('link', { name: RECORD.amend });
    act(() => opener.focus());
    await act(() => router.navigate({ href: opener.getAttribute('href') ?? '' }));
    const drawer = await amendDrawer();
    await waitFor(() => expect(drawer.contains(document.activeElement)).toBe(true));
    await within(drawer).findByRole('group', { name: 'Form actions' });
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: AMEND.cancel })));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: AMEND.drawerTitle })).toBeNull());
    expect(router.state.location.search).not.toHaveProperty('amend');
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('keeps what was typed when it is closed and opened again, and the next visit to the record reads it afresh once an amend is sent', async () => {
    const worker = checkinWorker({ record: submittedRecord() });
    const { router } = await openApp(AMEND_PATH, worker);
    const drawer = await amendDrawer();
    type('Pointer 1 of 3', 'Reworded in the amend');
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: AMEND.cancel })));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: AMEND.drawerTitle })).toBeNull());
    await act(() => router.navigate({ href: AMEND_PATH }));
    await amendDrawer();
    await waitFor(() => expect((screen.getByLabelText('Pointer 1 of 3') as HTMLInputElement).value).toBe('Reworded in the amend'));
    while (screen.queryByRole('button', { name: 'Next' }) !== null) await press('Next');
    act(() => fireEvent.click(screen.getByRole('radio', { name: AMEND.reasons.correction })));
    await press(AMEND.submit('Engineer C'));
    await waitFor(() => expect(router.state.location.search).not.toHaveProperty('amend'));
    expect(reads(worker)).toBe(1); // the amend's answer was shown: no read after it
    await act(() => router.navigate({ href: '/tasks' }));
    await act(() => router.navigate({ href: RECORD_PATH }));
    await waitFor(() => expect(reads(worker)).toBe(2)); // a later arrival reads afresh: nothing the amend left makes it skip that read
  });

  it('is for the author of a shared record only: the subject is told so, and the old address is "Page not found" for them and for a draft', async () => {
    await openApp(AMEND_PATH, checkinWorker({ viewer: PEOPLE.subject, record: submittedRecord() }));
    const drawer = await amendDrawer();
    expect(await within(drawer).findByText(AMEND.missing)).toBeTruthy();
    expect(within(drawer).queryByRole('textbox')).toBeNull();
    cleanup();
    await openApp(`${RECORD_PATH}/amend`, checkinWorker({ viewer: PEOPLE.subject, record: submittedRecord() }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Page not found');
    cleanup();
    await openApp(`${RECORD_PATH}/amend`, checkinWorker());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Page not found');
  });
});
