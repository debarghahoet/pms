import type { AnyRouter } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Area } from './area.ts';
import { IDLE_FALLBACK_MS, prefetchAreas } from './prefetch.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Just enough router: whether a page is up yet, and its onRendered event. */
function fakeRouter(pageUp = false) {
  const listeners = new Set<() => void>();
  const router = {
    state: { resolvedLocation: pageUp ? { pathname: '/tasks' } : undefined },
    subscribe: (_event: 'onRendered', listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return { router: router as unknown as AnyRouter, rendered: () => [...listeners].forEach((l) => l()), listeners };
}

const area = (id: string, prefetch = vi.fn(() => Promise.resolve())): Area & { prefetch: typeof prefetch } => ({ id, routes: [], prefetch });

/** A stand-in for requestIdleCallback that runs its callbacks only when told. */
function idle() {
  const callbacks: Array<() => void> = [];
  vi.stubGlobal('requestIdleCallback', vi.fn((cb: () => void) => callbacks.push(cb)));
  vi.stubGlobal('cancelIdleCallback', vi.fn((handle: number) => callbacks.splice(handle - 1, 1, () => {})));
  return () => callbacks.splice(0).forEach((cb) => cb());
}

describe('prefetchAreas (11 §11.4 rule 7)', () => {
  it("waits for the first page and then an idle moment, and downloads only the person's areas", () => {
    const runIdle = idle();
    const { router, rendered, listeners } = fakeRouter();
    const [tasks, me, admin] = [area('tasks'), area('me'), area('admin')];
    prefetchAreas(router, [tasks, me, admin], ['tasks', 'me']);
    runIdle();
    expect(tasks.prefetch).not.toHaveBeenCalled(); // no page yet
    rendered();
    expect(listeners.size).toBe(0); // once only
    expect(tasks.prefetch).not.toHaveBeenCalled(); // not idle yet
    runIdle();
    expect([tasks, me, admin].map((a) => a.prefetch.mock.calls.length)).toEqual([1, 1, 0]);
  });

  it('starts at once when the first page is already up', () => {
    const runIdle = idle();
    const tasks = area('tasks');
    prefetchAreas(fakeRouter(true).router, [tasks], ['tasks']);
    runIdle();
    expect(tasks.prefetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to a timer where the browser has no requestIdleCallback', () => {
    vi.stubGlobal('requestIdleCallback', undefined);
    vi.useFakeTimers();
    const tasks = area('tasks');
    prefetchAreas(fakeRouter(true).router, [tasks], ['tasks']);
    vi.advanceTimersByTime(IDLE_FALLBACK_MS - 1);
    expect(tasks.prefetch).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(tasks.prefetch).toHaveBeenCalledTimes(1);
  });

  it('leaves a failed download to the route, with no unhandled rejection', async () => {
    const runIdle = idle();
    const tasks = area('tasks', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    prefetchAreas(fakeRouter(true).router, [tasks], ['tasks']);
    runIdle();
    await Promise.resolve();
    expect(tasks.prefetch).toHaveBeenCalledTimes(1);
  });

  it('asks a function for the areas only when it runs, once the first page has loaded them (the session)', () => {
    const runIdle = idle();
    const { router, rendered } = fakeRouter();
    const [tasks, admin] = [area('tasks'), area('admin')];
    let session: string[] = []; // nothing before the first page
    const ids = vi.fn(() => session);
    prefetchAreas(router, [tasks, admin], ids);
    session = ['tasks'];
    rendered();
    expect(ids).not.toHaveBeenCalled();
    runIdle();
    expect(ids).toHaveBeenCalledTimes(1);
    expect([tasks, admin].map((a) => a.prefetch.mock.calls.length)).toEqual([1, 0]);
  });

  it('can be cancelled before it runs', () => {
    const runIdle = idle();
    const { router, rendered } = fakeRouter();
    const tasks = area('tasks');
    const cancel = prefetchAreas(router, [tasks], ['tasks']);
    cancel();
    rendered();
    runIdle();
    expect(tasks.prefetch).not.toHaveBeenCalled();
  });
});
