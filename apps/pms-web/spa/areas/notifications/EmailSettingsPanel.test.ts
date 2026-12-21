// @vitest-environment happy-dom
// The admin's Email panel (P12; API-409, API-410) through the fake Worker: the sentence for each mode, the counts, pausing after a confirm,
// resuming without one, a refused write said where the person is looking, and the same boxes while loading and when it failed. Synthetic only.
import { PILOT_NOTIFY_ENDPOINTS, type PilotNotifySettings } from '@pms/contracts/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, on, signedIn } from '../../testing/fakeWorker.ts';
import { mountAnnouncer, unmountAnnouncer } from '../../testing/app.ts';
import { EMAIL_SETTINGS as COPY } from './emailCopy.ts';
import { EmailSettingsPanel } from './EmailSettingsPanel.tsx';

// The panel reads its client from the signed-in layout's route context and its writes ask the router to read again: neither exists
// without the app, so the test gives the panel the fake Worker's client and a router that has nothing to read.
const held = vi.hoisted(() => ({ api: null as unknown, queryClient: null as unknown, session: { viewingAs: null } as unknown }));
vi.mock('../../shared/workspace.ts', () => ({ useWorkspace: () => ({ api: held.api, queryClient: held.queryClient, session: held.session }) }));
vi.mock('@tanstack/react-router', async (original) => ({ ...(await original<typeof import('@tanstack/react-router')>()), useRouter: () => ({ invalidate: () => Promise.resolve() }) }));

beforeEach(() => {
  mountAnnouncer();
  held.session = { viewingAs: null };
});
afterEach(() => {
  cleanup();
  unmountAnnouncer();
});

const settings = (more: Partial<PilotNotifySettings> = {}): PilotNotifySettings => ({
  emailPaused: false,
  outbox: { pending: 1, sent: 1234, failed: 0, captured: 7, suppressed: 2 },
  mode: 'send',
  ...more,
});

const VIEWING = { displayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2026-12-09T05:30:00.000Z' };

function open(answers: ReturnType<typeof on>) {
  const worker = signedIn({}, answers);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  held.api = worker.api;
  held.queryClient = queryClient;
  render(h(QueryClientProvider, { client: queryClient, children: h(EmailSettingsPanel) }));
  return worker;
}

const panel = (): HTMLElement => screen.getByRole('region', { name: COPY.heading });
const choice = (name: string): HTMLInputElement => screen.getByRole('radio', { name, hidden: true }) as HTMLInputElement;
const anyChosen = (): boolean => [...panel().querySelectorAll<HTMLInputElement>('input[type="radio"]')].some((input) => input.checked);
const counts = (): Record<string, string> =>
  Object.fromEntries([...panel().querySelectorAll('[data-component="summary-list"] > div')].map((group) => [group.querySelector('dt')?.textContent ?? '', group.querySelector('dd')?.textContent ?? '']));

describe('the Email panel', () => {
  it.each([
    ['send', COPY.mode.send],
    ['allowlist', COPY.mode.allowlist],
    ['capture', COPY.mode.capture],
  ] as const)('says what the site does with email in %s mode, and shows the five counts', async (mode, sentence) => {
    open(on(PILOT_NOTIFY_ENDPOINTS['API-409'], () => settings({ mode })));
    await waitFor(() => expect(panel().textContent).toContain(sentence));
    expect(counts()).toEqual({ Waiting: '1', Sent: '1,234', Failed: '0', 'Kept, not sent': '7', 'Held back': '2' });
    expect(choice(COPY.pause.on).checked).toBe(true);
    expect(choice(COPY.pause.paused).checked).toBe(false);
  });

  it('keeps the same boxes while loading and when the read failed: five tiles and the choice both times, with nothing chosen while the state is unknown', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    open(on(PILOT_NOTIFY_ENDPOINTS['API-409'], async () => (await gate, settings())));
    expect(Object.keys(counts())).toEqual(Object.values(COPY.counts));
    expect(panel().querySelectorAll('input[type="radio"]')).toHaveLength(2); // in the DOM, if not yet shown: the first 300 ms of a load show nothing
    expect(anyChosen()).toBe(false); // unknown is not "on"
    await act(async () => release());
    await waitFor(() => expect(counts().Sent).toBe('1,234'));
    cleanup();
    open(on(PILOT_NOTIFY_ENDPOINTS['API-409'], () => apiError('INTERNAL', 500)));
    await waitFor(() => expect(panel().textContent).toContain(COPY.failed));
    expect(Object.keys(counts())).toEqual(Object.values(COPY.counts));
    expect(counts().Sent).toBe('—');
    expect(panel().querySelectorAll('input[type="radio"]')).toHaveLength(2);
    expect(anyChosen()).toBe(false);
    fireEvent.click(choice(COPY.pause.paused)); // a press on an unknown state asks nothing
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('asks before pausing, pauses on yes, and then says so; Keep sending leaves everything as it was', async () => {
    let paused = false;
    const worker = open({
      ...on(PILOT_NOTIFY_ENDPOINTS['API-409'], () => settings({ emailPaused: paused })),
      ...on(PILOT_NOTIFY_ENDPOINTS['API-410'], ({ body }) => ((paused = body.emailPaused), settings({ emailPaused: paused }))),
    });
    await screen.findByRole('radio', { name: COPY.pause.paused });
    await waitFor(() => expect(choice(COPY.pause.on).checked).toBe(true));
    fireEvent.click(choice(COPY.pause.paused));
    const dialog = await screen.findByRole('alertdialog', { name: COPY.confirm.title });
    expect(dialog.textContent).toContain(COPY.confirm.body);
    fireEvent.click(within(dialog).getByRole('button', { name: COPY.confirm.keep }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(worker.calls.filter((call) => call.startsWith('POST'))).toEqual([]);
    expect(choice(COPY.pause.on).checked).toBe(true);

    fireEvent.click(choice(COPY.pause.paused));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: COPY.confirm.go }));
    await waitFor(() => expect(panel().textContent).toContain(COPY.mode.paused));
    expect(worker.requests.filter((r) => r.init.method === 'POST').map((r) => r.body)).toEqual([{ emailPaused: true }]);
    expect(choice(COPY.pause.paused).checked).toBe(true);
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('resumes at once, with no question', async () => {
    let paused = true;
    const worker = open({
      ...on(PILOT_NOTIFY_ENDPOINTS['API-409'], () => settings({ emailPaused: paused })),
      ...on(PILOT_NOTIFY_ENDPOINTS['API-410'], ({ body }) => ((paused = body.emailPaused), settings({ emailPaused: paused }))),
    });
    await waitFor(() => expect(panel().textContent).toContain(COPY.mode.paused));
    fireEvent.click(choice(COPY.pause.on));
    await waitFor(() => expect(panel().textContent).toContain(COPY.mode.send));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(worker.requests.filter((r) => r.init.method === 'POST').map((r) => r.body)).toEqual([{ emailPaused: false }]);
  });

  it("says in the dialog, in the API's words, when pausing was refused, and keeps the dialog open", async () => {
    open({
      ...on(PILOT_NOTIFY_ENDPOINTS['API-409'], () => settings()),
      ...on(PILOT_NOTIFY_ENDPOINTS['API-410'], () => apiError('VALIDATION_FAILED', 422)),
    });
    await waitFor(() => expect(choice(COPY.pause.on).checked).toBe(true));
    fireEvent.click(choice(COPY.pause.paused));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: COPY.confirm.go }));
    await waitFor(() => expect(within(screen.getByRole('alertdialog')).getByText('A message.')).toBeTruthy());
  });

  it('says "Switching…" while a resume is on its way, shows where it is going, and ignores a second press until it lands', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let paused = true;
    const worker = open({
      ...on(PILOT_NOTIFY_ENDPOINTS['API-409'], () => settings({ emailPaused: paused })),
      ...on(PILOT_NOTIFY_ENDPOINTS['API-410'], async ({ body }) => (await gate, (paused = body.emailPaused), settings({ emailPaused: paused }))),
    });
    await waitFor(() => expect(choice(COPY.pause.paused).checked).toBe(true));
    fireEvent.click(choice(COPY.pause.on));
    await waitFor(() => expect(panel().textContent).toContain(COPY.pause.switching));
    expect(choice(COPY.pause.on).checked).toBe(true); // the choice shows where it is going
    fireEvent.click(choice(COPY.pause.paused));
    fireEvent.click(choice(COPY.pause.on));
    await act(async () => release());
    await waitFor(() => expect(panel().textContent).not.toContain(COPY.pause.switching));
    await waitFor(() => expect(panel().textContent).toContain(COPY.mode.send));
    expect(worker.requests.filter((r) => r.init.method === 'POST').map((r) => r.body)).toEqual([{ emailPaused: false }]); // one write, not three
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('gives the view-only reason and changes nothing while an admin views as someone: no dialog, no write', async () => {
    held.session = { viewingAs: VIEWING };
    const worker = open({ ...on(PILOT_NOTIFY_ENDPOINTS['API-409'], () => settings()), ...on(PILOT_NOTIFY_ENDPOINTS['API-410'], () => settings({ emailPaused: true })) });
    await waitFor(() => expect(choice(COPY.pause.on).checked).toBe(true));
    expect(panel().textContent).toContain(COPY.pause.viewOnly);
    fireEvent.click(choice(COPY.pause.paused));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(worker.calls.filter((call) => call.startsWith('POST'))).toEqual([]);
    expect(choice(COPY.pause.on).checked).toBe(true);
  });

  it('keeps the guidance line short enough for one line in every state, so choosing moves nothing', () => {
    for (const line of [COPY.pause.description, COPY.pause.switching, COPY.pause.viewOnly]) expect(line.length).toBeLessThanOrEqual(40);
  });

  it('says only what the panel shows: counts, so the capture sentence promises no list of messages', async () => {
    open(on(PILOT_NOTIFY_ENDPOINTS['API-409'], () => settings({ mode: 'capture' })));
    await waitFor(() => expect(panel().textContent).toContain(COPY.mode.capture));
    expect(COPY.mode.capture).toMatch(/counted below/);
    expect(COPY.mode.capture).not.toMatch(/see what would go out|messages are kept/i);
    expect(panel().querySelector('table, ul, ol')).toBeNull(); // nothing to read but the five counts
  });
});
