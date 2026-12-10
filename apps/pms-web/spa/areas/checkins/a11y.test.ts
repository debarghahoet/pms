// @vitest-environment happy-dom
// The check-in screens for people who use a keyboard or a screen reader, and while an admin views as someone: the heading
// outline, the lists' semantics, the acknowledgement's card keeping its box without an inline style, and every write held
// with the bar's reason. The clock is IST's Wed 24 Feb 2027, 10:42. Synthetic data only.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { IDS, PEOPLE, checkinWorker, submittedRecord } from '../../testing/checkins.ts';
import { SESSION, json } from '../../testing/fakeWorker.ts';
import { ACKNOWLEDGE, AMEND, CLOSED, EDITOR, RECORD, VERSIONS, WRITE } from './copy.ts';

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
const WRITE_PATH = `/tasks?write=${IDS.record}`;
const AMEND_PATH = `${RECORD_PATH}?amend=${IDS.record}`;
const VIEWING = { displayName: 'HR Admin A', startedAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 1_800_000).toISOString() };

/** The session of `person`, viewed by an admin: the whole session is theirs, and view only. */
const viewedAs = (person: { id: string; displayName: string }) => ({
  'GET /api/v1/session': () => json({ ...SESSION, person: { ...person, status: 'active' as const }, viewingAs: VIEWING }),
});

const levels = () => [...document.querySelectorAll('main h1, main h2, main h3, main h4')].map((node) => Number(node.tagName.slice(1)));
/** Whether the levels go from one heading to a deeper one with a level missing. */
const skips = (list: readonly number[]) => list.some((level, index) => index > 0 && level > (list[index - 1] ?? 0) + 1);
const ready = () => waitFor(() => expect(document.querySelector('main [aria-busy="true"]')).toBeNull());

describe('the record: structure', () => {
  it('has one h1 and an outline that never skips a level, for the author and for the subject with their note', async () => {
    await openApp(RECORD_PATH, checkinWorker({ record: submittedRecord() }));
    await ready();
    expect(levels().filter((level) => level === 1)).toHaveLength(1);
    expect(skips(levels())).toBe(false);
    cleanup();
    await openApp(RECORD_PATH, checkinWorker({ viewer: PEOPLE.subject, record: submittedRecord() }));
    await ready();
    expect(levels().filter((level) => level === 1)).toHaveLength(1);
    expect(skips(levels())).toBe(false);
  });

  it('lists the versions as a named list, and the action items as a list a screen reader counts', async () => {
    await openApp(RECORD_PATH, checkinWorker({ record: submittedRecord() }));
    const versions = await screen.findByRole('list', { name: VERSIONS.heading });
    expect(within(versions).getAllByRole('listitem').length).toBeGreaterThan(0);
    expect(within(screen.getByRole('main')).getAllByRole('list').length).toBeGreaterThanOrEqual(2); // the items, then the versions
  });

  it('shows the shared status as the kit’s chip, with its word and its meaning, never colour alone', async () => {
    await openApp(RECORD_PATH, checkinWorker({ record: submittedRecord() }));
    const chip = (await screen.findByText('Submitted and locked')).closest('[data-component="status-chip"]') as HTMLElement;
    expect(chip).not.toBeNull();
    expect(chip.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });
});

/** The levels of the headings in a drawer, in reading order: a modal hides the page, so its own outline is what is read. */
const drawerLevels = (drawer: HTMLElement) => [...drawer.querySelectorAll('h1, h2, h3, h4')].map((node) => Number(node.tagName.slice(1)));

describe('the drawers: structure', () => {
  it('names the draft’s drawer by its title (an h2, under the page’s one h1), and keeps its outline from skipping a level', async () => {
    await openApp(WRITE_PATH, checkinWorker());
    const drawer = await screen.findByRole('dialog', { name: WRITE.title });
    await within(drawer).findByRole('group', { name: 'Form actions' });
    expect(levels().filter((level) => level === 1)).toHaveLength(1);
    expect(drawerLevels(drawer)[0]).toBe(2);
    expect(skips([1, ...drawerLevels(drawer)])).toBe(false);
  });

  it('names the amend’s drawer the same way', async () => {
    await openApp(AMEND_PATH, checkinWorker({ record: submittedRecord() }));
    const drawer = await screen.findByRole('dialog', { name: AMEND.drawerTitle });
    await within(drawer).findByRole('group', { name: 'Form actions' });
    expect(levels().filter((level) => level === 1)).toHaveLength(1);
    expect(drawerLevels(drawer)[0]).toBe(2);
    expect(skips([1, ...drawerLevels(drawer)])).toBe(false);
  });
});

describe('the acknowledgement keeps its card’s box without an inline style', () => {
  it('keeps the hidden form in the confirmation’s cell, inert, so the card is as tall as before and nothing is reachable', async () => {
    await openApp(RECORD_PATH, checkinWorker({ viewer: PEOPLE.subject, record: submittedRecord() }));
    const panel = (await screen.findByRole('heading', { level: 2, name: ACKNOWLEDGE.heading })).closest('section') as HTMLElement;
    act(() => fireEvent.click(within(panel).getByRole('button', { name: ACKNOWLEDGE.button })));
    const confirmation = await within(panel).findByText(ACKNOWLEDGE.done('Wed 24 Feb 2027', false), { selector: 'p' });
    await waitFor(() => expect(document.activeElement).toBe(confirmation));
    // the card and its parts set no height of their own (a kit part may style itself)
    expect(panel.hasAttribute('style')).toBe(false);
    expect(panel.querySelectorAll('div[style], form[style], p[style], section[style]')).toHaveLength(0);
    const form = panel.querySelector('form') as HTMLFormElement;
    expect(form.hasAttribute('inert')).toBe(true);
    expect(form.parentElement).toBe(confirmation.parentElement?.parentElement);
    expect(within(panel).queryByRole('button', { name: ACKNOWLEDGE.button })).toBeNull(); // inert: out of the accessibility tree and the tab order
  });
});

describe('while an admin views as the person (view only)', () => {
  it('holds Acknowledge with the bar’s reason, sends nothing, and still shows the record', async () => {
    const worker = checkinWorker({ viewer: PEOPLE.subject, record: submittedRecord(), answers: viewedAs(PEOPLE.subject) });
    await openApp(RECORD_PATH, worker);
    const button = await screen.findByRole('button', { name: ACKNOWLEDGE.button });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent).toMatch(/view only/);
    act(() => fireEvent.click(button));
    expect(worker.calls.some((call) => call.startsWith('POST'))).toBe(false);
  });

  it('hides Amend from the author, and still says the record is locked', async () => {
    await openApp(RECORD_PATH, checkinWorker({ record: submittedRecord(), answers: viewedAs(PEOPLE.manager) }));
    await screen.findByText(/It's locked\./);
    expect(screen.queryByRole('link', { name: RECORD.amend })).toBeNull();
    expect(screen.queryByText(RECORD.lockedAmend, { exact: false })).toBeNull();
  });

  it('holds the amend’s Submit with the reason, since the amend is a write', async () => {
    await openApp(AMEND_PATH, checkinWorker({ record: submittedRecord(), answers: viewedAs(PEOPLE.manager) }));
    await screen.findByRole('dialog', { name: AMEND.drawerTitle });
    while (screen.queryByRole('button', { name: 'Next' }) !== null) act(() => fireEvent.click(screen.getByRole('button', { name: 'Next' })));
    const submit = await screen.findByRole('button', { name: AMEND.submit('Engineer C') });
    const reasons = (submit.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent);
    expect(reasons.join(' ')).toMatch(/view only/i);
  });

  it('starts no check-in: it says so, as an outcome, and sends no start', async () => {
    const worker = checkinWorker({ assignment: 'pending', answers: viewedAs(PEOPLE.manager) });
    await openApp(`/check-ins/${IDS.assignment}/edit`, worker);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(CLOSED.viewOnly.title));
    expect(screen.getByRole('link', { name: EDITOR.back.label }).getAttribute('href')).toBe('/tasks');
    expect(worker.calls.some((call) => call.startsWith('POST'))).toBe(false);
  });

  it('shows an own draft as an existing record only: not what it says, and no editor that would save it', async () => {
    const worker = checkinWorker({ answers: viewedAs(PEOPLE.manager) }); // a started draft, the manager's
    await openApp(RECORD_PATH, worker);
    expect(await screen.findByText(RECORD.metadataOnly)).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Form actions' })).toBeNull();
    expect(worker.calls.some((call) => call.startsWith('PUT') || call.startsWith('POST'))).toBe(false);
  });

  it('opens the draft’s drawer to say it is view only, not what it says, and reads and saves nothing', async () => {
    const worker = checkinWorker({ answers: viewedAs(PEOPLE.manager) });
    await openApp(WRITE_PATH, worker);
    const drawer = await screen.findByRole('dialog', { name: WRITE.title });
    expect(await within(drawer).findByText(WRITE.viewOnly)).toBeTruthy();
    expect(within(drawer).queryByRole('textbox')).toBeNull();
    expect(worker.calls.some((call) => call.startsWith('PUT') || call.startsWith('POST') || call.includes(`/records/${IDS.record}`))).toBe(false);
  });
});
