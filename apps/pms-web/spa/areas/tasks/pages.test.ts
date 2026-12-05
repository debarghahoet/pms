// @vitest-environment happy-dom
// SCR-02 My tasks (09 §3.3, §3.4, W-01, W-02) on API-007, through the fake Worker (../../testing/checkins.ts), and the
// proof of concept's loop from it: a manager starts and submits the check-in from their list, and the employee
// acknowledges it from theirs. The clock is IST's Wed 24 Feb 2027, 10:42. Synthetic data only.
import type { Task } from '@pms/contracts/api';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { announced, heading, mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { IDS, PEOPLE, checkinWorker, submittedRecord } from '../../testing/checkins.ts';
import { SESSION, json, signedIn, type Answer } from '../../testing/fakeWorker.ts';
import { ACKNOWLEDGE, EDITOR, RECORD } from '../checkins/copy.ts';
import { TASKS } from './copy.ts';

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

const PROGRAMME = { id: IDS.programme, title: 'Tech growth check-ins' };
const HOLD = TASKS.hold(PEOPLE.subject.displayName);
const RECORD_PATH = `/check-ins/${IDS.record}`;

/** The manager's own check-in of Fri 29 Jan, still to acknowledge, overdue (D88: it stays until it's done). */
const OVERDUE_ACKNOWLEDGEMENT: Task = {
  kind: 'acknowledge_checkin',
  recordId: '8e9f0a1b-2c3d-4e5f-a6b7-c8d9e0f1a2b3',
  programme: PROGRAMME,
  recordOn: '2027-01-29',
  dueOn: '2027-02-05',
};

/** March's check-in with another report, which the manager runs as the department head's delegate. */
const LATER_DELEGATED: Task = {
  kind: 'hold_checkin',
  state: 'pending',
  assignmentId: '1b2c3d4e-5f60-4718-8293-a4b5c6d7e8f9',
  recordId: null,
  programme: PROGRAMME,
  cycle: { id: '3c4d5e6f-7081-4923-8a4b-5c6d7e8f9a0b', periodKey: '2027-03' },
  subject: { id: '4d5e6f70-8192-4a3b-9c4d-5e6f7a8b9c0e', displayName: 'Engineer F' },
  onBehalfOf: PEOPLE.departmentHead,
  dueOn: '2027-03-31',
  closesOn: '2027-04-05',
};

const reads = (worker: { calls: string[] }) => worker.calls.filter((call) => call === 'GET /api/v1/me/tasks').length;
const link = (name: string) => screen.getByRole('link', { name });
const described = (element: Element) =>
  (element.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent)
    .join(' ');
/** The list under a group's h2. */
const group = (name: string) => screen.getByRole('heading', { level: 2, name }).nextElementSibling as HTMLElement;
const press = (name: string) => act(() => fireEvent.click(screen.getByRole('button', { name })));
const type = (label: string, value: string) => act(() => fireEvent.change(screen.getByLabelText(label), { target: { value } }));

/** Whether `text` shows on the page at any moment while `run` goes on. */
async function showsDuring(text: string, run: () => Promise<unknown>): Promise<boolean> {
  let seen = false;
  const observer = new MutationObserver(() => {
    seen ||= document.body.textContent?.includes(text) ?? false;
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  await run();
  observer.disconnect();
  return seen;
}

describe('SCR-02: the list', () => {
  it('groups the tasks by urgency, each group an h2 over its list, and each task one link described by its line', async () => {
    const worker = checkinWorker({ assignment: 'pending', otherTasks: [OVERDUE_ACKNOWLEDGEMENT, LATER_DELEGATED] });
    await openApp('/tasks', worker);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(TASKS.title);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h2) => h2.textContent)).toEqual(['Overdue', 'Due this week', 'Later']);

    const overdue = within(group('Overdue')).getByRole('link', { name: 'Acknowledge your check-in of Fri 29 Jan' });
    expect(overdue.getAttribute('href')).toBe(`/check-ins/${OVERDUE_ACKNOWLEDGEMENT.recordId}`);
    expect(described(overdue)).toBe('Tech growth check-ins · Overdue by 19 days (was due Fri 5 Feb)');
    expect(overdue.closest('li')?.querySelector('[data-component="icon"]')).toBeTruthy(); // △ beside the words

    const hold = within(group('Due this week')).getByRole('link', { name: HOLD });
    expect(hold.getAttribute('href')).toBe(`/check-ins/${IDS.assignment}/edit`);
    expect(described(hold)).toBe('Not started · Tech growth check-ins · February 2027 · Due Fri 26 Feb · in 2 days');

    const delegated = within(group('Later')).getByRole('link', { name: TASKS.hold('Engineer F') });
    expect(described(delegated)).toBe(
      'Not started · Tech growth check-ins · March 2027 · for Department head E · Due Wed 31 Mar · in 35 days',
    );
    expect(screen.getAllByRole('link', { name: /^(Hold|Acknowledge)/ })).toHaveLength(3);
    expect(reads(worker)).toBe(1);
  });

  it('opens a draft in progress at its record, marked as a draft', async () => {
    await openApp('/tasks', checkinWorker());
    const hold = link(HOLD);
    expect(hold.getAttribute('href')).toBe(RECORD_PATH);
    expect(described(hold)).toMatch(/^Draft · /);
  });

  it('says there is nothing to do, with no list, when API-007 sends none', async () => {
    await openApp('/tasks', signedIn());
    expect(screen.getByText(TASKS.empty)).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    expect(within(screen.getByRole('main')).queryByRole('list')).toBeNull();
  });

  it("offers no link to a check-in not started in read-only mode, which can't start it; a draft still opens", async () => {
    const session = { ...SESSION, person: { ...PEOPLE.manager, status: 'active' as const }, mode: 'read_only' as const };
    const draftId = '5e6f7081-92a3-4b4c-8d5e-6f7a8b9c0d1e';
    const draft: Task = { ...LATER_DELEGATED, state: 'in_progress', recordId: draftId };
    const worker = checkinWorker({ assignment: 'pending', otherTasks: [draft], answers: { 'GET /api/v1/session': () => json(session) } });
    await openApp('/tasks', worker);
    expect(screen.queryByRole('link', { name: HOLD })).toBeNull();
    expect(screen.getByText(HOLD)).toBeTruthy();
    expect(link(TASKS.hold('Engineer F')).getAttribute('href')).toBe(`/check-ins/${draftId}`);
  });
});

describe('SCR-02: loading and errors (09 §3.7; 11 §11.4, §11.6)', () => {
  it('shows its skeleton after 300 ms, in the page\'s boxes and busy, then the list once, focused and announced once', async () => {
    let answer = () => {};
    const ready = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const worker = checkinWorker({ assignment: 'pending', answers: { 'GET /api/v1/me/tasks': () => ready.then(() => json({ tasks: [] })) } });
    const { router } = await openApp('/me', worker);
    act(() => {
      void router.navigate({ to: '/tasks' });
    });
    await act(() => vi.advanceTimersByTimeAsync(350));
    const region = document.querySelector('main [aria-busy="true"]');
    expect(region?.getAttribute('data-skeleton')).toBe('shown');
    expect(region?.querySelectorAll('li')).toHaveLength(5);
    expect(region?.querySelectorAll('[data-component="skeleton-bar"]')).toHaveLength(11); // the group's title, two per row
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(TASKS.title); // the route's title, shown at once
    act(() => answer());
    await act(() => vi.advanceTimersByTimeAsync(250)); // the skeleton's least time (11 §11.4 rule 4)
    await waitFor(() => expect(document.querySelector('main [aria-busy]')).toBeNull());
    expect(screen.getByText(TASKS.empty)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })));
    expect(announced().filter((said) => said === TASKS.title)).toHaveLength(1);
  });

  it('says it has no list when API-007 fails on the first visit, and its button loads it again', async () => {
    let up = false;
    const tasks: Answer = () => (up ? json({ tasks: [] }) : Promise.reject(new TypeError('Failed to fetch')));
    await openApp('/tasks', checkinWorker({ assignment: 'pending', answers: { 'GET /api/v1/me/tasks': tasks } }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(TASKS.title);
    expect(screen.getByText(TASKS.failed)).toBeTruthy();
    up = true;
    await press(TASKS.reload);
    expect(await screen.findByText(TASKS.empty)).toBeTruthy();
    expect(screen.queryByText(TASKS.failed)).toBeNull();
  });

  it('keeps the last list, marked as possibly out of date, when a later visit fails to read it', async () => {
    let up = true;
    const tasks: Answer = () => (up ? json({ tasks: [LATER_DELEGATED] }) : Promise.reject(new TypeError('Failed to fetch')));
    const { go } = await openApp('/tasks', checkinWorker({ assignment: 'pending', answers: { 'GET /api/v1/me/tasks': tasks } }));
    expect(link(TASKS.hold('Engineer F'))).toBeTruthy();
    await go('/me');
    up = false;
    await go('/tasks');
    expect(screen.getByText(TASKS.outOfDate)).toBeTruthy();
    expect(link(TASKS.hold('Engineer F'))).toBeTruthy();
    up = true;
    await press(TASKS.reload);
    await waitFor(() => expect(screen.queryByText(TASKS.outOfDate)).toBeNull());
  });
});

describe('the loop: hold a check-in from My tasks, then acknowledge it from My tasks', () => {
  it("the manager starts it from the list and submits it; back on My tasks, it's gone, and the old list never showed", async () => {
    const worker = checkinWorker({ assignment: 'pending' });
    const { go } = await openApp('/tasks', worker);
    const editor = await go(link(HOLD).getAttribute('href') ?? '');
    expect(editor.textContent).toBe(EDITOR.title('Engineer C', 'Tech growth check-ins'));
    type('Pointer 1 of 3', 'Shipped the billing retry fix');
    type('Pointer 2 of 3', 'Led the design review');
    await press(EDITOR.submit('Engineer C'));
    expect(await heading(RECORD.titleFor('Engineer C', 'Wed 24 Feb 2027'))).toBeTruthy();
    expect(await showsDuring(HOLD, () => go('/tasks'))).toBe(false);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(TASKS.title);
    expect(screen.getByText(TASKS.empty)).toBeTruthy();
    expect(reads(worker)).toBe(2); // read again on arrival
  });

  it('the employee opens it from their list and acknowledges it; back on My tasks, it has gone', async () => {
    const worker = checkinWorker({ viewer: PEOPLE.subject, record: submittedRecord() });
    const { go } = await openApp('/tasks', worker);
    const acknowledge = within(group('Due this week')).getByRole('link', { name: 'Acknowledge your check-in of Wed 24 Feb' });
    expect(described(acknowledge)).toBe('Tech growth check-ins · Due Wed 3 Mar · in 7 days');
    expect(await go(acknowledge.getAttribute('href') ?? '')).toBeTruthy();
    await press(ACKNOWLEDGE.button);
    expect(await screen.findByText(ACKNOWLEDGE.done('Wed 24 Feb 2027', false), { selector: 'p' })).toBeTruthy();
    expect(await showsDuring('Acknowledge your check-in', () => go('/tasks'))).toBe(false);
    expect(screen.getByText(TASKS.empty)).toBeTruthy();
    expect(reads(worker)).toBe(2);
  });
});
