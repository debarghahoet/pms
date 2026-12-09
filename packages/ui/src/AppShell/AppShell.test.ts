// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { type ReactNode, createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Banner, Notice } from '../Banner/Banner.tsx';
import { RoleNav } from '../RoleNav/RoleNav.tsx';
import { AppShell, type AppShellProps, HEADER_SIZE_PROPERTY, MAIN_ID, SKIP_LINK_TEXT } from './AppShell.tsx';

/** The module's source, read from disk: Vitest turns a CSS import into an empty module. */
async function css(): Promise<string> {
  const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  const source = await fs.readFile(`${root}${decodeURIComponent(new URL('./AppShell.module.css', import.meta.url).pathname)}`, 'utf8');
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** A ResizeObserver whose callbacks run when the test says the boxes changed. */
class FakeResizeObserver {
  static all: FakeResizeObserver[] = [];
  targets: Element[] = [];
  constructor(readonly callback: () => void) {
    FakeResizeObserver.all.push(this);
  }
  observe(target: Element): void {
    this.targets.push(target);
  }
  disconnect(): void {
    this.targets = [];
  }
  static resize(): void {
    for (const observer of FakeResizeObserver.all) if (observer.targets.length > 0) observer.callback();
  }
}

beforeEach(() => {
  FakeResizeObserver.all = [];
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  // happy-dom lays nothing out: the header is 56 high, every other box 0
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const height = this.tagName === 'HEADER' ? 56 : 0;
    return { height, width: 0, x: 0, y: 0, top: 0, left: 0, right: 0, bottom: height, toJSON: () => ({}) } as DOMRect;
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const NAV = h(RoleNav, { items: [{ id: 'tasks', label: 'Tasks', href: '/tasks' }], current: { id: 'tasks', at: 'page' } });
const signedIn = (extra: Partial<AppShellProps> = {}, page: ReactNode = h('h1', null, 'My tasks')) =>
  h(AppShell, { variant: 'signed-in', homeHref: '/tasks', nav: NAV, ...extra } as AppShellProps, page);
const property = (name: string) => document.documentElement.style.getPropertyValue(name);

describe('AppShell (CMP-64)', () => {
  it('starts every page with the skip link, the first stop, which focuses <main> without touching the URL', () => {
    render(signedIn());
    const focusable = document.querySelectorAll('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
    const skip = screen.getByRole('link', { name: SKIP_LINK_TEXT });
    expect(focusable[0]).toBe(skip);
    expect(skip.getAttribute('href')).toBe(`#${MAIN_ID}`);
    const before = window.location.href;
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    act(() => {
      fireEvent(skip, click);
    });
    expect(click.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('main'));
    expect(window.location.href).toBe(before);
  });

  it('gives the page its landmarks: banner, navigation and exactly one main, holding the page', () => {
    render(signedIn());
    expect(screen.getByRole('banner').tagName).toBe('HEADER');
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
    const mains = screen.getAllByRole('main');
    expect(mains).toHaveLength(1);
    expect(mains[0]?.id).toBe(MAIN_ID);
    expect(mains[0]?.getAttribute('tabindex')).toBe('-1');
    expect(screen.getByRole('heading', { name: 'My tasks' }).closest('main')).toBe(mains[0]);
  });

  it('links "PMS" to the home it is given', () => {
    render(signedIn({ homeHref: '/home' }));
    expect(screen.getByRole('link', { name: 'PMS' }).getAttribute('href')).toBe('/home');
  });

  it("holds the navigation's narrow button in the bar, with its links out of the header until it opens", () => {
    render(signedIn());
    const header = screen.getByRole('banner');
    expect(within(header).getByRole('button', { name: 'Menu' }).getAttribute('aria-expanded')).toBe('false');
    expect(within(header).getAllByRole('link').map((link) => link.textContent)).toEqual(['PMS', 'Tasks']);
  });

  it('has no navigation in the minimal variant, for sign-in and outcome pages', () => {
    render(h(AppShell, { variant: 'minimal', homeHref: '/tasks' }, h('h1', null, 'Sign in')));
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByRole('link', { name: 'PMS' })).toBeTruthy();
    expect(document.querySelector('[data-component="app-shell"]')?.getAttribute('data-variant')).toBe('minimal');
  });

  it('orders the frame: skip link, header, the banner stack, main, then the notice bar, which is out of flow', () => {
    render(
      signedIn({
        banners: h(Banner, { kind: 'environment', children: 'A banner' }),
        notice: h(Notice, { kind: 'network', children: 'A notice' }),
      }),
    );
    const root = document.querySelector('[data-component="app-shell"]');
    const parts = [...(root?.children ?? [])].map((n) => n.getAttribute('data-component') ?? n.tagName);
    expect(parts).toEqual(['A', 'HEADER', 'banner-stack', 'MAIN', 'notice-bar']);
    expect(screen.getByText('A banner').closest('header')).toBeNull();
    expect(screen.getByText('A notice').closest('[role="status"]')).not.toBeNull();
  });

  it('has no banner stack without banners, and still the notice bar, whose live regions wait for a notice (CMP-37)', () => {
    render(signedIn());
    expect(document.querySelector('[data-component="banner-stack"]')).toBeNull();
    const bar = document.querySelector('[data-component="notice-bar"]');
    expect([...(bar?.children ?? [])].map((region) => [region.getAttribute('role'), region.textContent])).toEqual([
      ['alert', ''],
      ['status', ''],
    ]);
  });

  it('keeps one notice bar while notices come and go, so each is announced (11 §11.7 rule 5)', () => {
    const { rerender } = render(signedIn());
    const bar = document.querySelector('[data-component="notice-bar"]');
    rerender(signedIn({ notice: h(Notice, { kind: 'read-only', children: 'Read-only' }) }));
    rerender(signedIn({ notice: h(Notice, { kind: 'paused', children: 'Paused' }) }));
    expect(screen.getByText('Paused').closest('[role="alert"]')).not.toBeNull();
    rerender(signedIn());
    expect(document.querySelectorAll('[data-component="notice-bar"]')).toHaveLength(1);
    expect(document.querySelector('[data-component="notice-bar"]')).toBe(bar);
  });

  it('writes the header height for the page, and keeps it current (11 §11.7 rule 6)', () => {
    render(signedIn());
    expect(property(HEADER_SIZE_PROPERTY)).toBe('56px');
    // the navigation wraps to a second row at a narrower width: the observer reports it
    vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
      const height = this.tagName === 'HEADER' ? 100 : 0;
      return { height, width: 0, x: 0, y: 0, top: 0, left: 0, right: 0, bottom: height, toJSON: () => ({}) } as DOMRect;
    });
    act(() => FakeResizeObserver.resize());
    expect(property(HEADER_SIZE_PROPERTY)).toBe('100px');
  });

  it('removes the header size when it unmounts, so the next shell measures its own', () => {
    const { unmount } = render(signedIn());
    unmount();
    expect(property(HEADER_SIZE_PROPERTY)).toBe('');
  });

  it('works where the browser has no ResizeObserver, measuring once per render', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    render(signedIn());
    expect(property(HEADER_SIZE_PROPERTY)).toBe('56px');
  });

  // Type-level: the minimal variant takes no navigation, search or person menu.
  function types() {
    // @ts-expect-error minimal has no nav
    h(AppShell, { variant: 'minimal', homeHref: '/tasks', nav: NAV });
    // @ts-expect-error signed-in needs its nav
    h(AppShell, { variant: 'signed-in', homeHref: '/tasks' });
  }
  void types;

  describe('geometry (11 §8.2, §11.4, §11.7)', () => {
    const rule = (source: string, selector: string): string => {
      const escaped = selector.replace(/[.():[\]]/g, '\\$&');
      return new RegExp(`(?:^|[\\s}])${escaped}\\s*{([^}]*)}`).exec(source)?.[1] ?? '';
    };

    it('wraps every rule in the components layer', async () => {
      expect((await css()).trim().startsWith('@layer components {')).toBe(true);
    });

    it("pads <main>'s end by the notice bar's and a form's fixed action bar's measured sizes (rule 6; AG-00's fixed bar)", async () => {
      expect(rule(await css(), '.main')).toMatch(/padding-block-end:\s*calc\(var\(--dock-size, 0px\) \+ var\(--dock-offset, 0px\)\);/);
    });

    it('keeps a focused element clear of the sticky header, the notice bar and a form\'s action bar (2.4.11)', async () => {
      expect(rule(await css(), ':global(html)')).toMatch(/scroll-padding-block:\s*var\(--header-size, 0px\) calc\(var\(--dock-size, 0px\) \+ var\(--dock-offset, 0px\)\);/);
    });

    it('makes the header sticky with a 56 px floor: 10 + 36 + 9 + the 1 px hairline', async () => {
      const source = await css();
      const header = rule(source, '.header');
      expect(header).toMatch(/position:\s*sticky;/);
      expect(header).toMatch(/z-index:\s*var\(--z-sticky\);/);
      expect(header).toMatch(/min-block-size:\s*var\(--layout-header-height\);/);
      expect(header).toMatch(/border-block-end:\s*var\(--size-border\) solid/);
      expect(rule(source, '.bar')).toMatch(
        /padding-block:\s*var\(--size-header-padding-block\) calc\(var\(--size-header-padding-block\) - var\(--size-border\)\);/,
      );
    });

    it('reveals the skip link with a transform only, out of flow, above everything', async () => {
      const source = await css();
      const skip = rule(source, '.skip');
      expect(skip).toMatch(/position:\s*fixed;/);
      expect(skip).toMatch(/z-index:\s*var\(--z-skiplink\);/);
      expect(skip).toMatch(/transform:\s*translateY\(/);
      const shown = rule(source, '.skip:focus-visible');
      expect(shown).toMatch(/transform:\s*none;/);
      expect(shown.split(';').map((d) => d.split(':')[0]?.trim()).filter(Boolean).sort()).toEqual(['outline', 'outline-offset', 'transform']);
    });

    it('centres the content at most 1280 wide, between the gutters', async () => {
      const source = await css();
      expect(rule(source, '.content')).toMatch(/max-inline-size:\s*var\(--layout-content-max\);/);
      expect(rule(source, '.main')).toMatch(/padding-inline:\s*var\(--layout-gutter\);/);
    });
  });
});
