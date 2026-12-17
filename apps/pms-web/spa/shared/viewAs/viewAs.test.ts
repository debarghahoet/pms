// @vitest-environment happy-dom
// Admin view-as in the browser (apps/pms-web/spa/shared/viewAs) on the fake Worker, under the signed-in shell like any
// workspace page: the bar that says who is viewing as whom, the button that asks for a reason, and the helper a screen
// uses to switch its writes off. Every person is a role label.
import { type Session, WS_VIEWAS_ENDPOINTS } from '@pms/contracts/api';
import { Button, type ButtonProps, toast } from '@pms/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory, createRoute, createRouter } from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement as h, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '../../queryClient.ts';
import { rootRoute, signedInLayout } from '../../routing/shell.tsx';
import { type Answer, apiError, fakeId, on, signedIn } from '../../testing/fakeWorker.ts';
import { VIEW_AS } from './copy.ts';
import { useViewOnly, viewOnlyProps } from './hooks.ts';
import { viewAsNavigation } from './navigation.ts';
import { ViewAsButton } from './ViewAsButton.tsx';
import { minutesLeft, viewAsBanner, viewAsBannerFromHint } from './ViewAsBanner.tsx';

afterEach(() => {
  cleanup();
  toast.clear(); // the toast queue outlives a render
  vi.restoreAllMocks();
});

const TARGET = { id: fakeId(7), displayName: 'Tech Engineer A' };
const ADMIN_NAME = 'HR Admin A';
const inMinutes = (m: number): string => new Date(Date.now() + m * 60_000).toISOString();
const viewingSession = (expiresInMinutes = 29.5): Partial<Session> => ({
  person: { id: TARGET.id, displayName: TARGET.displayName, status: 'active' },
  viewingAs: { displayName: ADMIN_NAME, startedAt: inMinutes(-0.5), expiresAt: inMinutes(expiresInMinutes) },
});
const ADMIN: Partial<Session> = { capabilities: ['workspace.admin'] };

/**
 * A page of the probe's own under the signed-in shell, which draws the bar: the button, and a write control that
 * follows view-only.
 */
function Probe(): ReactNode {
  const viewOnly = useViewOnly();
  return h(
    'div',
    null,
    h('h1', null, 'Probe'),
    h(ViewAsButton, { person: TARGET }),
    h(Button, { variant: 'primary', ...viewOnlyProps(viewOnly), children: 'Create thing' } satisfies ButtonProps),
  );
}
const probeRoute = createRoute({ getParentRoute: () => signedInLayout, path: '/probe', component: Probe });
const routeTree = rootRoute.addChildren([signedInLayout.addChildren([probeRoute])]);

async function openProbe(session: Partial<Session>, answers: Record<string, Answer> = {}) {
  const go = vi.spyOn(viewAsNavigation, 'go').mockImplementation(() => {});
  const worker = signedIn(session, answers);
  const queryClient = createQueryClient();
  const router = createRouter({
    routeTree,
    context: { queryClient, api: worker.api, system: worker.system },
    history: createMemoryHistory({ initialEntries: ['/probe'] }),
  });
  render(h(QueryClientProvider, { client: queryClient, children: h(RouterProvider, { router: router as never }) }));
  await screen.findByRole('heading', { level: 1, name: 'Probe' });
  return { worker, go };
}

const posts = (worker: { requests: { url: string; init: RequestInit; body: unknown }[] }) => worker.requests.filter((r) => r.init.method === 'POST');

describe('minutesLeft', () => {
  it('rounds up, so the last minute reads 1, and never goes below 0', () => {
    const at = Date.parse('2026-12-09T05:00:00.000Z');
    const left = (ms: number) => minutesLeft(new Date(at + ms).toISOString(), at);
    expect(left(30 * 60_000)).toBe(30);
    expect(left(29 * 60_000 + 1)).toBe(30);
    expect(left(60_000)).toBe(1);
    expect(left(1)).toBe(1);
    expect(left(0)).toBe(0);
    expect(left(-5_000)).toBe(0);
  });
});

describe('the bar', () => {
  it('says who is viewed as whom, plainly view only, with the time left and a Stop viewing button, once', async () => {
    await openProbe(viewingSession());
    const bar = document.querySelector('[data-view-as]');
    expect(bar?.textContent).toContain(`Viewing as ${TARGET.displayName} · view only · 30 min left`);
    expect(screen.getAllByText(/view only/i)).toHaveLength(1); // not again in a chip or a second line
    expect(bar?.textContent).toContain('Stop viewing');
    expect(bar?.textContent).not.toContain(ADMIN_NAME); // the admin's own name is not repeated: the bar says each thing once
    expect(bar?.textContent).toContain('30 min left');
    expect(bar?.getAttribute('data-kind')).toBe('acting-for');
    expect(screen.getByRole('button', { name: VIEW_AS.banner.exitAs(TARGET.displayName) })).toBeTruthy();
  });

  it('is not there when nobody is viewing as someone', async () => {
    await openProbe({});
    expect(document.querySelector('[data-view-as]')).toBeNull();
    expect(viewAsBanner({ person: { id: TARGET.id, displayName: TARGET.displayName, status: 'active' }, viewingAs: null }, signedIn().api)).toBeNull();
  });

  it('is drawn from the hint before the session answers: the same words and button, the name left blank, the minutes from the hint, and nothing when it has run out', () => {
    expect(VIEW_AS.banner.viewing(TARGET.displayName)).toBe(`${VIEW_AS.banner.viewingBefore}${TARGET.displayName}${VIEW_AS.banner.viewingAfter}`);
    expect(viewAsBannerFromHint(null, signedIn().api)).toBeNull();
    const { container } = render(viewAsBannerFromHint(inMinutes(29.5), signedIn().api) ?? null);
    const bar = container.querySelector('[data-view-as]');
    expect(bar?.textContent).toContain('Viewing as ');
    expect(bar?.textContent).toContain(' · view only · 30 min left');
    expect(bar?.querySelectorAll('[data-component="skeleton-bar"]')).toHaveLength(1); // where the name will be
    expect(screen.getByRole('button', { name: VIEW_AS.banner.exit })).toBeTruthy();
  });

  it('exits: ends the viewing at the API, then loads the people page afresh', async () => {
    const { worker, go } = await openProbe(viewingSession(), on(WS_VIEWAS_ENDPOINTS['API-348'], () => ({ stopped: true })));
    fireEvent.click(screen.getByRole('button', { name: VIEW_AS.banner.exitAs(TARGET.displayName) }));
    await waitFor(() => expect(go).toHaveBeenCalledWith('/people'));
    expect(posts(worker).map((r) => r.url)).toEqual(['/api/v1/org/view-as/stop']);
    expect(new Headers(posts(worker)[0]?.init.headers).get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('stays, with the button free to press again, when ending the viewing fails', async () => {
    const { worker, go } = await openProbe(viewingSession(), on(WS_VIEWAS_ENDPOINTS['API-348'], () => apiError('INTERNAL', 500)));
    fireEvent.click(screen.getByRole('button', { name: VIEW_AS.banner.exitAs(TARGET.displayName) }));
    await waitFor(() => expect(posts(worker)).toHaveLength(1));
    await waitFor(() => expect(screen.getByRole('button', { name: VIEW_AS.banner.exitAs(TARGET.displayName) }).getAttribute('data-pending')).toBeNull());
    expect(go).not.toHaveBeenCalled();
    expect((await screen.findAllByText(VIEW_AS.banner.exitFailed)).length).toBeGreaterThan(0); // a refusal is said, not swallowed
  });

  it('leaves for the people page by itself when the time runs out', async () => {
    const { go } = await openProbe(viewingSession(-1));
    await waitFor(() => expect(go).toHaveBeenCalledWith('/people'));
    // once, though the layout draws its bar twice while loading and loaded (tests wrap a pending component, so the bar is a new one)
    expect(go).toHaveBeenCalledTimes(1);
  });
});

describe('the button', () => {
  const button = () => screen.queryByRole('button', { name: VIEW_AS.button.open(TARGET.displayName) });

  it('is shown to an admin only: not to anyone else, not while already viewing, not for oneself', async () => {
    await openProbe({});
    expect(button()).toBeNull();
    cleanup();
    await openProbe({ ...ADMIN, ...viewingSession() });
    expect(button()).toBeNull();
    cleanup();
    await openProbe({ ...ADMIN, person: { id: TARGET.id, displayName: 'HR Admin A', status: 'active' } });
    expect(button()).toBeNull();
    cleanup();
    await openProbe(ADMIN);
    expect(button()).toBeTruthy();
  });

  it('builds its dialog on the first press, not for every row, and gives focus back to the button when it closes', async () => {
    await openProbe(ADMIN);
    expect(screen.queryByRole('dialog')).toBeNull();
    const opener = button() as HTMLElement;
    opener.focus();
    fireEvent.click(opener);
    const dialog = await screen.findByRole('dialog', { name: VIEW_AS.dialog.title(TARGET.displayName) });
    expect(dialog.contains(document.activeElement)).toBe(true); // focus moved into the reason field
    fireEvent.click(within(dialog).getByRole('button', { name: VIEW_AS.dialog.cancel }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(button())); // React Aria restores it a frame after the dialog goes
  });

  it('asks for a reason first: nothing is sent while it is missing or too short', async () => {
    const { worker, go } = await openProbe(ADMIN, on(WS_VIEWAS_ENDPOINTS['API-347'], ({ body }) => ({ person: TARGET, startedAt: inMinutes(0), expiresAt: inMinutes(body.reason.length) })));
    fireEvent.click(button() as HTMLElement);
    const dialog = await screen.findByRole('dialog', { name: VIEW_AS.dialog.title(TARGET.displayName) });
    expect(dialog.textContent).toContain('view only');
    fireEvent.click(screen.getByRole('button', { name: VIEW_AS.dialog.start }));
    expect(await screen.findByText(VIEW_AS.dialog.reasonTooShort)).toBeTruthy();
    fireEvent.change(screen.getByRole('textbox', { name: new RegExp(VIEW_AS.dialog.reason) }), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: VIEW_AS.dialog.start }));
    expect(screen.getByText(VIEW_AS.dialog.reasonTooShort)).toBeTruthy();
    expect(posts(worker)).toEqual([]);
    expect(go).not.toHaveBeenCalled();
  });

  it('starts the viewing with the reason, then loads the app again at Home', async () => {
    const { worker, go } = await openProbe(ADMIN, on(WS_VIEWAS_ENDPOINTS['API-347'], () => ({ person: TARGET, startedAt: inMinutes(0), expiresAt: inMinutes(30) })));
    fireEvent.click(button() as HTMLElement);
    await screen.findByRole('dialog');
    fireEvent.change(screen.getByRole('textbox', { name: new RegExp(VIEW_AS.dialog.reason) }), { target: { value: '  Checking what this person sees  ' } });
    fireEvent.click(screen.getByRole('button', { name: VIEW_AS.dialog.start }));
    await waitFor(() => expect(go).toHaveBeenCalledWith('/home'));
    expect(posts(worker)).toHaveLength(1);
    expect(posts(worker)[0]?.url).toBe('/api/v1/org/view-as');
    expect(posts(worker)[0]?.body).toEqual({ personId: TARGET.id, reason: 'Checking what this person sees' });
  });

  it('says so, and does not leave the page, when the API refuses', async () => {
    const { go } = await openProbe(ADMIN, on(WS_VIEWAS_ENDPOINTS['API-347'], () => apiError('VALIDATION_FAILED', 400, { fields: ['personId'] })));
    fireEvent.click(button() as HTMLElement);
    await screen.findByRole('dialog');
    fireEvent.change(screen.getByRole('textbox', { name: new RegExp(VIEW_AS.dialog.reason) }), { target: { value: 'Checking what this person sees' } });
    fireEvent.click(screen.getByRole('button', { name: VIEW_AS.dialog.start }));
    expect(await screen.findByText(VIEW_AS.dialog.refused)).toBeTruthy();
    expect(go).not.toHaveBeenCalled();
  });
});

describe('the helper for screens', () => {
  it('disables a write while view-only, pointing at the bar\'s visible words, and leaves it alone otherwise', async () => {
    await openProbe(viewingSession());
    const write = screen.getByRole('button', { name: 'Create thing' });
    expect(write.getAttribute('aria-disabled')).toBe('true');
    const reason = write.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(reason)?.textContent).toContain('view only');
    cleanup();
    await openProbe({});
    expect(screen.getByRole('button', { name: 'Create thing' }).getAttribute('aria-disabled')).toBeNull();
    expect(viewOnlyProps(false)).toEqual({});
  });
});

describe('the bar\'s look', () => {
  const css = async (): Promise<string> => {
    const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
    const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
    return (await fs.readFile(`${root}${decodeURIComponent(new URL('./views.module.css', import.meta.url).pathname)}`, 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
  };

  it('is calm: no warning colours, no heavy edge and no weight of its own over the kit\'s banner', async () => {
    const source = await css();
    expect(source).not.toMatch(/warning|danger|border|font-weight|background/);
    expect(source).not.toMatch(/\[data-component="banner"\]/); // it restyles nothing in the kit's banner
  });

  it('keeps its countdown in a box of fixed width, in tabular figures, so the words never move', async () => {
    expect(/\.time\s*{([^}]*)}/.exec(await css())?.[1]).toMatch(/min-inline-size:\s*11ch;[^}]*font-variant-numeric/);
  });

  it('marks the words with an eye, a shape and not only a colour', async () => {
    await openProbe(viewingSession());
    expect(document.querySelector('[data-view-as] [data-icon="eye"]')).not.toBeNull();
  });
});
