// @vitest-environment happy-dom
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router';
import { act, cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// The announcer's test hooks aren't in @pms/ui's index; the module is the same one the app imports.
import { mountAnnouncer, unmountAnnouncer } from '../../../packages/ui/src/LiveAnnouncer/LiveAnnouncer.tsx';
import { createQueryClient } from './queryClient.ts';
import { AREAS, createAppRouter } from './router.tsx';
import type { Area } from './routing/area.ts';

const PAGES = AREAS.flatMap((area: Area) => area.routes);
const pathOf = (route: (typeof PAGES)[number]) => (route.options as { path: string }).path;

beforeEach(() => mountAnnouncer());
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  document.title = '';
  vi.restoreAllMocks();
});

const announced = () => [...document.querySelectorAll('[data-politeness="polite"] > div')].map((n) => n.textContent);
const heading = () => screen.findByRole('heading', { level: 1 });

/** The app's router on a memory history, rendered, with its first page up. */
async function open(path: string) {
  const history = createMemoryHistory({ initialEntries: [path] });
  const router = createAppRouter({ queryClient: createQueryClient(), history });
  render(h(RouterProvider, { router }));
  await heading();
  const go = async (href: string) => {
    await act(() => router.navigate({ href }));
    return heading();
  };
  return { router, history, go };
}

describe('router (08 §2.6, 09 §3.2)', () => {
  it('opens / on My tasks, replacing the entry so Back never lands on the redirect', async () => {
    const { router, history } = await open('/');
    expect((await heading()).textContent).toBe('My tasks');
    expect(router.state.location.pathname).toBe('/tasks');
    expect(history.length).toBe(1);
  });

  it.each(PAGES.map((route) => [pathOf(route), route.options.staticData?.title] as const))(
    'renders %s inside <main>, titled "%s · PMS"',
    async (path, title) => {
      await open(path);
      const h1 = await heading();
      expect(h1.textContent).toBe(title);
      expect(h1.closest('main')).not.toBeNull();
      expect(document.title).toBe(`${title} · PMS`);
    },
  );

  it('gives every area page its own lazy chunk: a component that loads before it renders (D80)', () => {
    for (const route of PAGES) {
      expect(route.options.component, pathOf(route)).toHaveProperty('preload', expect.any(Function));
    }
  });

  it('shows the same "Page not found" for any path no area has, inside <main> (UX-16)', async () => {
    await open('/team/2f1c6a3e-8b7d-4c1e-9a55-0d6f3b2a7c10');
    const h1 = await heading();
    expect(h1.textContent).toBe('Page not found');
    expect(h1.closest('main')).not.toBeNull();
    expect(document.title).toBe('Page not found · PMS');
  });

  it('sets the timing and loading options of 11 §11.4 for every route', async () => {
    const { router } = await open('/tasks');
    expect(router.options).toMatchObject({
      defaultPendingMs: 300,
      defaultPendingMinMs: 200,
      defaultPreload: false,
      scrollRestoration: false,
    });
  });
});

describe('route changes (11 §15.2)', () => {
  it('moves nothing on the first page of a visit, so the skip link stays the first stop', async () => {
    for (const path of ['/tasks', '/', '/nowhere']) {
      await open(path);
      expect(document.activeElement).toBe(document.body);
      expect(announced()).toEqual([]);
      cleanup();
    }
  });

  it('after an SPA navigation, focuses the new h1 and announces the page by name', async () => {
    const { go } = await open('/tasks');
    const h1 = await go('/me');
    expect(h1.textContent).toBe('My performance');
    expect(document.activeElement).toBe(h1);
    expect(h1.getAttribute('tabindex')).toBe('-1');
    expect(announced()).toEqual(['My performance']);
    expect(document.title).toBe('My performance · PMS');
  });

  it('does the same for a page that is not found', async () => {
    const { go } = await open('/tasks');
    const h1 = await go('/nowhere');
    expect(h1.textContent).toBe('Page not found');
    expect(document.activeElement).toBe(h1);
    expect(announced()).toEqual(['Page not found']);
  });

  it('moves nothing when only the query string or the hash changes, where filters live (09 §3.2)', async () => {
    const { router, go } = await open('/tasks');
    await go('/tasks?status=overdue');
    await go('/tasks?status=overdue#due');
    expect(router.state.location.href).toBe('/tasks?status=overdue#due');
    expect(document.activeElement).toBe(document.body);
    expect(announced()).toEqual([]);
  });

  it('writes nothing to browser storage while navigating or leaving the page (AZ-51)', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const { go } = await open('/');
    await go('/me');
    await go('/nowhere');
    window.dispatchEvent(new Event('pagehide'));
    expect(setItem).not.toHaveBeenCalled();
    expect([sessionStorage.length, localStorage.length]).toEqual([0, 0]);
  });
});
