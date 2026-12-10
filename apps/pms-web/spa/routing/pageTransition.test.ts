// @vitest-environment happy-dom
// A page change's cross-fade (routing/pageTransition.tsx): which navigations run inside the browser's view
// transition, the one box that takes part, and what its stylesheet may animate. No test here sees the fade itself:
// happy-dom draws nothing, so the browser's part is stubbed and the stylesheet is read as text.
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { heading, openApp } from '../testing/app.ts';
import { signedIn, signedOut } from '../testing/fakeWorker.ts';
import { PAGE_TRANSITION, PAGE_TRANSITION_TYPE, pageTransitionTypes } from './pageTransition.tsx';

// The chunks these tests visit, imported before them: on a busy machine a first import can outlast a findBy's second.
beforeAll(async () => {
  await Promise.all([import('../areas/home/pages.tsx'), import('../areas/tasks/pages.tsx'), import('../areas/sign-in/pages.tsx')]);
});

afterEach(() => {
  cleanup();
  document.title = '';
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'startViewTransition');
});

/** The module's source, read from disk: Vitest turns a CSS import into an empty module. */
async function css(): Promise<string> {
  const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  const source = await fs.readFile(`${root}${decodeURIComponent(new URL('./pageTransition.module.css', import.meta.url).pathname)}`, 'utf8');
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}

type Update = () => Promise<void>;
/** The browser's `document.startViewTransition`, with typed transitions: it runs the update and records the types. */
function stubViewTransitions(): string[][] {
  const started: string[][] = [];
  Object.defineProperty(document, 'startViewTransition', {
    configurable: true,
    value: (arg: Update | { update: Update; types: string[] }) => {
      started.push(typeof arg === 'function' ? [] : arg.types);
      const done = Promise.resolve().then(typeof arg === 'function' ? arg : arg.update);
      return { updateCallbackDone: done, finished: done, ready: done };
    },
  });
  vi.stubGlobal('CSS', { supports: () => true });
  return started;
}

describe('which navigations cross-fade', () => {
  const at = (pathname: string) => ({ pathname }) as NonNullable<Parameters<typeof pageTransitionTypes>[0]['fromLocation']>;

  it('a change of page does; the first page of a visit and a change of query string alone do not', () => {
    expect(pageTransitionTypes({ fromLocation: at('/home'), pathChanged: true })).toEqual([PAGE_TRANSITION_TYPE]);
    expect(pageTransitionTypes({ fromLocation: undefined, pathChanged: true })).toBe(false);
    expect(pageTransitionTypes({ fromLocation: at('/goals'), pathChanged: false })).toBe(false);
    expect(PAGE_TRANSITION.types).toBe(pageTransitionTypes);
  });

  it('none while a guided tour is on the screen: a view transition would draw the page over the tour\'s dim', () => {
    const tour = document.createElement('div');
    tour.dataset['component'] = 'tour';
    document.body.append(tour);
    try {
      expect(pageTransitionTypes({ fromLocation: at('/home'), pathChanged: true })).toBe(false);
    } finally {
      tour.remove();
    }
    expect(pageTransitionTypes({ fromLocation: at('/home'), pathChanged: true })).toEqual([PAGE_TRANSITION_TYPE]);
  });

  it('runs a change of page inside one view transition, and nothing else', async () => {
    const started = stubViewTransitions();
    const { router, go } = await openApp('/tasks', signedIn());
    expect(started).toEqual([]); // the first page paints as it is
    expect((await go('/home')).textContent).toBe('Home');
    expect(started).toEqual([[PAGE_TRANSITION_TYPE]]);
    await act(() => router.navigate({ href: '/home?from=tasks' }));
    await act(() => router.navigate({ href: '/home#team' }));
    expect(started).toEqual([[PAGE_TRANSITION_TYPE]]);
  });

  it('changes page at once in a browser without view transitions', async () => {
    const { go } = await openApp('/tasks', signedIn());
    expect('startViewTransition' in document).toBe(false);
    expect((await go('/home')).textContent).toBe('Home');
  });
});

describe('the box that cross-fades', () => {
  it('holds the page and nothing of the shell, once a document, signed in or not', async () => {
    await openApp('/home', signedIn());
    const outlets = document.querySelectorAll('[data-page-outlet]');
    expect(outlets).toHaveLength(1);
    const outlet = outlets[0];
    expect(outlet?.closest('main')).not.toBeNull();
    expect(outlet?.contains(await heading())).toBe(true);
    expect(document.querySelector('[data-component="app-shell"] header')?.contains(outlet ?? null)).toBe(false);
    expect(document.querySelector('[data-component="sidebar"]')?.contains(outlet ?? null)).toBe(false);
    expect(screen.getByRole('navigation', { name: 'Main' }).closest('[data-page-outlet]')).toBeNull();

    cleanup();
    await openApp('/sign-in', signedOut());
    expect(document.querySelectorAll('[data-page-outlet]')).toHaveLength(1);
    expect(document.querySelector('[data-page-outlet]')?.contains(await heading())).toBe(true);
  });
});

describe('the stylesheet', () => {
  it('takes the document out, names only the outlet, and animates nothing but the two pictures, for --motion-base', async () => {
    const source = await css();
    expect(source).toMatch(/:global\(html\)\s*\{\s*view-transition-name:\s*none;\s*\}/);
    expect(source).toMatch(/\.outlet\s*\{\s*view-transition-name:\s*pms-page;\s*\}/);
    expect(source).toMatch(/::view-transition-group\(pms-page\)\)\s*\{\s*animation-name:\s*none;\s*\}/);
    expect([...source.matchAll(/animation-duration:\s*([^;]+);/g)].map((m) => m[1])).toEqual(['var(--motion-base)']);
    // every declaration is one of these: no size, no place, no keyframes of its own
    expect([...new Set([...source.matchAll(/^\s*([a-z-]+):\s/gm)].map((m) => m[1]))].sort()).toEqual([
      'animation-duration',
      'animation-name',
      'animation-timing-function',
      'view-transition-name',
    ]);
  });

  it('pictures nothing under reduced motion', async () => {
    const reduced = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?\})\s*\}/.exec(await css())?.[1] ?? '';
    expect(reduced).toMatch(/\.outlet\s*\{\s*view-transition-name:\s*none;\s*\}/);
  });
});
