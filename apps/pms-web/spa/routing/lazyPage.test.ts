// @vitest-environment happy-dom
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ROUTER_OPTIONS } from '../router.tsx';
import { lazyPage } from './lazyPage.ts';

afterEach(cleanup);

function PageA() {
  return h('h1', null, 'Page A');
}
function PageB() {
  return h('h1', null, 'Page B');
}
function Skeleton() {
  return h('p', null, 'Loading B');
}

/** A chunk whose arrival the test controls. */
function chunk() {
  const attempts: Array<{ resolve: () => void; reject: (e: Error) => void }> = [];
  const load = vi.fn(
    () => new Promise<{ PageB: typeof PageB }>((resolve, reject) => attempts.push({ resolve: () => resolve({ PageB }), reject })),
  );
  return { load, attempts };
}

/** /a renders at once; /b is a lazy page with the app's timing options. */
function app(load: () => Promise<{ PageB: typeof PageB }>, withSkeleton = false) {
  const root = createRootRoute();
  const a = createRoute({ getParentRoute: () => root, path: '/a', component: PageA });
  const b = createRoute({
    getParentRoute: () => root,
    path: '/b',
    component: lazyPage(load, 'PageB'),
    ...(withSkeleton ? { pendingComponent: Skeleton } : {}),
  });
  const router = createRouter({
    routeTree: root.addChildren([a, b]),
    history: createMemoryHistory({ initialEntries: ['/a'] }),
    ...ROUTER_OPTIONS,
  });
  render(h(RouterProvider, { router }));
  return router;
}

const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

describe('lazyPage (08 §2.6, 11 §11.4)', () => {
  it("loads the area's code once, however many routes and prefetches ask for it", async () => {
    const load = vi.fn(() => Promise.resolve({ PageB }));
    const Page = lazyPage(load, 'PageB');
    await Promise.all([Page.preload(), Page.preload()]);
    await Page.preload();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('keeps the old page up while the chunk loads, then swaps once', async () => {
    const { load, attempts } = chunk();
    const router = app(load);
    await screen.findByText('Page A');
    void router.navigate({ href: '/b' });
    await wait(50);
    expect(load).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Page A')).toBeTruthy();
    await act(async () => attempts[0]?.resolve());
    expect(await screen.findByText('Page B')).toBeTruthy();
    expect(screen.queryByText('Page A')).toBeNull();
  });

  it("shows the route's skeleton only after 300 ms, and keeps it at least 200 ms (UX-29)", async () => {
    const { load, attempts } = chunk();
    const router = app(load, true);
    await screen.findByText('Page A');
    void router.navigate({ href: '/b' });
    await wait(250);
    expect(screen.queryByText('Loading B')).toBeNull();
    await waitFor(() => expect(screen.getByText('Loading B')).toBeTruthy(), { timeout: 300 });
    await act(async () => attempts[0]?.resolve());
    await wait(100);
    expect(screen.getByText('Loading B')).toBeTruthy(); // not yet 200 ms on screen
    expect(await screen.findByText('Page B', {}, { timeout: 400 })).toBeTruthy();
  });

  it("turns a failed chunk into the route's error page, keeps nothing in storage, and loads again on Try again", async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const { load, attempts } = chunk();
    const router = app(load);
    await screen.findByText('Page A');
    void router.navigate({ href: '/b' });
    await wait(10);
    await act(async () => attempts[0]?.reject(new TypeError('Failed to fetch dynamically imported module: /assets/pages-x.js')));
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe("We can't reach the PMS right now");
    expect(setItem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await wait(10);
    expect(load).toHaveBeenCalledTimes(2);
    await act(async () => attempts[1]?.resolve());
    expect(await screen.findByText('Page B')).toBeTruthy();
    setItem.mockRestore();
  });
});
