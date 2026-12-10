// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { type ReactNode, createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Banner } from '../Banner/Banner.tsx';
import { Notice } from '../Banner/Notice.tsx';
import { RouterProvider } from 'react-aria-components';
import { RoleNav } from '../RoleNav/RoleNav.tsx';
import { AppShell, type AppShellProps, HEADER_SIZE_PROPERTY, MAIN_ID, SKIP_LINK_TEXT } from './AppShell.tsx';
import { NAV_MENU, NAV_STORAGE_KEY, PANEL_CLOSE, PEEK_CLOSE_DELAY, PEEK_OPEN_DELAY, SIDEBAR_TOGGLE, useShell } from './shell.ts';

/** The module's source, read from disk: Vitest turns a CSS import into an empty module. */
async function readCss(url: URL): Promise<string> {
  const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  const source = await fs.readFile(`${root}${decodeURIComponent(url.pathname)}`, 'utf8');
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}
const css = (): Promise<string> => readCss(new URL('./AppShell.module.css', import.meta.url));
const scrollAreaCss = (): Promise<string> => readCss(new URL('../ScrollArea/ScrollArea.module.css', import.meta.url));

/** The declarations of the first rule whose selector is exactly this one. */
const rule = (source: string, selector: string): string => {
  const escaped = selector.replace(/[.():[\]]/g, '\\$&');
  return new RegExp(`(?:^|[\\s}])${escaped}\\s*{([^}]*)}`).exec(source)?.[1] ?? '';
};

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
  unobserve(target: Element): void {
    this.targets = this.targets.filter((candidate) => candidate !== target);
  }
  disconnect(): void {
    this.targets = [];
  }
  static resize(): void {
    for (const observer of FakeResizeObserver.all) if (observer.targets.length > 0) observer.callback();
  }
}


/** A window whose width the test sets: `matchMedia` answers the shell's wide query and tells its listeners when it changes. */
class Viewport {
  wide = true;
  listeners = new Set<() => void>();
  install(): void {
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() {
        return viewport.wide && query.includes('1024px');
      },
      media: query,
      addEventListener: (_: string, listener: () => void) => viewport.listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => viewport.listeners.delete(listener),
    }));
    window.matchMedia = globalThis.matchMedia;
  }
  set(wide: boolean): void {
    this.wide = wide;
    for (const listener of [...this.listeners]) listener();
  }
}
let viewport = new Viewport();

beforeEach(() => {
  FakeResizeObserver.all = [];
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  viewport = new Viewport();
  viewport.install();
  window.localStorage.clear();
  // happy-dom lays nothing out: the top bar is 56 high, every other box 0
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const height = this.tagName === 'HEADER' ? 56 : 0;
    return { height, width: 0, x: 0, y: 0, top: 0, left: 0, right: 0, bottom: height, toJSON: () => ({}) } as DOMRect;
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

const GROUPS = [
  {
    id: 'work',
    label: 'Work',
    items: [
      { id: 'tasks', label: 'Tasks', href: '/tasks', icon: 'tasks' as const },
      { id: 'goals', label: 'Goals', href: '/goals', icon: 'goal' as const },
    ],
  },
];
const NAV = h(RoleNav, { groups: GROUPS, current: { id: 'tasks', at: 'page' } });
/** A person control that says where it was asked to draw itself, so the placement is visible. */
const person = (placement: 'sidebar' | 'bar') => h('button', { type: 'button', 'data-person': placement }, 'Person');
const signedIn = (extra: Partial<AppShellProps> = {}, page: ReactNode = h('h1', null, 'My tasks')) =>
  h(AppShell, { variant: 'signed-in', homeHref: '/tasks', nav: NAV, section: 'Tasks', person, ...extra } as AppShellProps, page);
const property = (name: string) => document.documentElement.style.getPropertyValue(name);
const root = () => document.querySelector('[data-component="app-shell"]') as HTMLElement;
const menuButton = () => screen.getByRole('button', { name: NAV_MENU.button });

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

  it('gives the page its landmarks: banner, one navigation and exactly one main, holding the page', () => {
    render(signedIn({ status: h('span', null, 'State') }));
    expect(screen.getByRole('banner').tagName).toBe('HEADER');
    expect(screen.getAllByRole('navigation')).toHaveLength(1);
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
    const mains = screen.getAllByRole('main');
    expect(mains).toHaveLength(1);
    expect(mains[0]?.id).toBe(MAIN_ID);
    expect(mains[0]?.getAttribute('tabindex')).toBe('-1');
    expect(screen.getByRole('heading', { name: 'My tasks' }).closest('main')).toBe(mains[0]);
  });

  it('links "PMS" to the home it is given, once, at the top of the sidebar', () => {
    render(signedIn({ homeHref: '/home' }));
    const links = screen.getAllByRole('link', { name: 'PMS' });
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute('href')).toBe('/home');
    expect(links[0]?.closest('[data-component="sidebar"]')).not.toBeNull();
  });

  it("names the current section at the narrow screen's top bar start, as a label and not a heading, so the page's h1 stays the only one", () => {
    viewport.set(false);
    render(signedIn({ section: 'Goals' }));
    const header = screen.getByRole('banner');
    expect(within(header).getByText('Goals').tagName).toBe('P');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(within(header).queryByRole('heading')).toBeNull();
  });

  it('draws no top bar on a wide screen unless it has a state chip or search to hold: the page\'s own header is the top, and no 56 px is spent', () => {
    render(signedIn({ section: 'Goals' }));
    expect(screen.queryByRole('banner')).toBeNull();
    expect(screen.queryByText('Goals')).toBeNull(); // the sidebar marks the section, and the page says it
    expect(property(HEADER_SIZE_PROPERTY)).toBe('0px');
    cleanup();
    render(signedIn({ search: h('input', { 'aria-label': 'Search' }) }));
    expect(screen.getByRole('banner')).toBeTruthy();
  });

  it('has no navigation in the minimal variant, for sign-in and outcome pages, and "PMS" in its bar', () => {
    render(h(AppShell, { variant: 'minimal', homeHref: '/tasks' }, h('h1', null, 'Sign in')));
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByRole('link', { name: 'PMS' }).closest('header')).not.toBeNull();
    expect(root().getAttribute('data-variant')).toBe('minimal');
    expect(document.querySelector('[data-component="sidebar"]')).toBeNull();
  });

  it("mounts the page's own scrollbar once, in every variant, hidden from assistive technology and out of the flow", () => {
    Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 800 });
    Object.defineProperty(document.documentElement, 'scrollHeight', { configurable: true, value: 2400 });
    for (const variant of ['minimal', 'pending'] as const) {
      render(h(AppShell, { variant, homeHref: '/tasks' }, variant === 'minimal' ? h('h1', null, 'Sign in') : undefined));
      const bars = document.querySelectorAll('[data-component="page-scrollbar"]');
      expect(bars, variant).toHaveLength(1);
      expect(bars[0]?.getAttribute('aria-hidden')).toBe('true');
      expect(bars[0]?.closest('[data-component="app-shell"]')).not.toBeNull();
      cleanup();
    }
    render(signedIn());
    expect(document.querySelectorAll('[data-component="page-scrollbar"]')).toHaveLength(1);
    Reflect.deleteProperty(document.documentElement, 'clientHeight');
    Reflect.deleteProperty(document.documentElement, 'scrollHeight');
  });

  it("is the signed-in frame's shape, with nothing in it yet, while the session loads: the sidebar's rows as stand-ins, one <main>", () => {
    render(h(AppShell, { variant: 'pending', homeHref: '/tasks' }));
    expect(root().getAttribute('data-variant')).toBe('pending');
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByRole('link', { name: 'PMS' }).closest('[data-component="sidebar"]')).not.toBeNull();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(document.querySelectorAll('[data-component="sidebar"] [aria-hidden="true"] span').length).toBeGreaterThan(5);
    expect(screen.queryByRole('button', { name: SIDEBAR_TOGGLE.collapse })).toBeNull();
  });

  it('orders the frame: skip link, sidebar, then the content column (banners, main; and the top bar when there is a chip or search), then the notice bar, which is out of flow', () => {
    render(
      signedIn({
        banners: h(Banner, { kind: 'environment', children: 'A banner' }),
        notice: h(Notice, { kind: 'network', children: 'A notice' }),
      }),
    );
    const parts = [...root().children].map((n) => n.getAttribute('data-component') ?? n.tagName);
    expect(parts).toEqual(['A', 'sidebar', 'DIV', 'notice-bar']);
    const column = root().children[2] as HTMLElement;
    expect([...column.children].map((n) => n.getAttribute('data-component') ?? n.tagName)).toEqual(['banner-stack', 'MAIN']);
    expect(screen.getByText('A banner').closest('header')).toBeNull();
    expect(screen.getByText('A banner').closest('[data-component="sidebar"]')).toBeNull();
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

  it('writes the top bar height for the page, and keeps it current (11 §11.7 rule 6)', () => {
    render(signedIn({ status: h('span', null, 'State') }));
    expect(property(HEADER_SIZE_PROPERTY)).toBe('56px');
    // a longer section name wraps the bar to a second row: the observer reports it
    vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
      const height = this.tagName === 'HEADER' ? 100 : 0;
      return { height, width: 0, x: 0, y: 0, top: 0, left: 0, right: 0, bottom: height, toJSON: () => ({}) } as DOMRect;
    });
    act(() => FakeResizeObserver.resize());
    expect(property(HEADER_SIZE_PROPERTY)).toBe('100px');
  });

  it('removes the header size when it unmounts, so the next shell measures its own', () => {
    const { unmount } = render(signedIn({ status: h('span', null, 'State') }));
    unmount();
    expect(property(HEADER_SIZE_PROPERTY)).toBe('');
  });

  it('works where the browser has no ResizeObserver, measuring once per render', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    render(signedIn({ status: h('span', null, 'State') }));
    expect(property(HEADER_SIZE_PROPERTY)).toBe('56px');
  });

  describe('the top bar', () => {
    const help = (placement: 'sidebar' | 'bar') => h('button', { type: 'button', 'data-help': placement }, 'Help');
    it('holds its state on a wide screen, with the person alone in the sidebar\'s foot: Help is an entry of the person menu, so it is nowhere else', () => {
      render(signedIn({ status: h('span', null, 'State'), help }));
      const header = screen.getByRole('banner');
      expect(within(header).getByText('State')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Help' })).toBeNull();
      expect(within(header).queryByRole('button', { name: 'Person' })).toBeNull();
      expect(screen.getAllByRole('button', { name: 'Person' })).toHaveLength(1);
      expect(screen.getByRole('button', { name: 'Person' }).dataset['person']).toBe('sidebar');
      expect(screen.getByRole('button', { name: 'Person' }).closest('[data-component="sidebar"]')).not.toBeNull();
    });

    it('puts Help and the person at the bar\'s end below 1024 px', () => {
      viewport.set(false);
      render(signedIn({ help }));
      const header = screen.getByRole('banner');
      expect(within(header).getByRole('button', { name: 'Help' }).dataset['help']).toBe('bar');
      expect(within(header).getByRole('button', { name: 'Person' })).toBeTruthy();
    });

    it('has no menu button on a wide screen', () => {
      render(signedIn());
      expect(screen.queryByRole('button', { name: NAV_MENU.button })).toBeNull();
    });
  });

  describe('the pinned sidebar is remembered', () => {
    /** The remembered choice of a pinned sidebar. */
    const PINNED = '0';

    it('starts as the icon rail, and the pin control names what it does', () => {
      render(signedIn());
      expect(root().dataset['nav']).toBe('collapsed');
      expect(screen.getByRole('button', { name: SIDEBAR_TOGGLE.expand }).getAttribute('aria-expanded')).toBe('false');
    });

    it('pins the full sidebar open on press, and writes the choice down', () => {
      render(signedIn());
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: SIDEBAR_TOGGLE.expand }));
      });
      expect(root().dataset['nav']).toBe('expanded');
      expect(window.localStorage.getItem(NAV_STORAGE_KEY)).toBe(PINNED);
      expect(screen.getByRole('navigation', { name: 'Main' }).dataset['collapsed']).toBe('false');
      expect(screen.getByRole('button', { name: SIDEBAR_TOGGLE.collapse }).getAttribute('aria-expanded')).toBe('true');
      expect(screen.getByRole('link', { name: 'Goals' })).toBeTruthy();
    });

    it('still opens as the rail for a visit that left it there before the sidebar was pinned', () => {
      window.localStorage.setItem(NAV_STORAGE_KEY, '1');
      render(signedIn());
      expect(root().dataset['nav']).toBe('collapsed');
    });

    describe('the rail holds compact squares', () => {
      const sidebar = () => document.querySelector('[data-component="sidebar"]') as HTMLElement;

      it('draws the mark alone as a link named "PMS", with a tooltip beside it, and the product word only when pinned open', async () => {
        window.localStorage.setItem(NAV_STORAGE_KEY, PINNED);
        const { unmount } = render(signedIn());
        expect(sidebar().textContent).toContain('Performance');
        unmount();
        window.localStorage.clear();
        render(signedIn());
        expect(sidebar().textContent).not.toContain('Performance');
        const brand = screen.getByRole('link', { name: 'PMS' });
        expect(brand.dataset['collapsed']).toBe('true');
        expect([...brand.children].map((child) => child.textContent)).toEqual(['PMS']);
        await act(async () => {
          fireEvent.keyDown(document.body, { key: 'Tab' });
          brand.focus();
        });
        const tip = await screen.findByRole('tooltip');
        expect(within(tip).getByText('PMS')).toBeTruthy();
        expect(tip.dataset['placement']).toBe('right');
      });

      it('makes every control in the sidebar an icon-only item with a name, and a tooltip on focus, beside it', async () => {
        render(signedIn());
        const controls = [...sidebar().querySelectorAll<HTMLElement>('a, button')].filter((el) => el.dataset['person'] === undefined);
        // the mark, the pin button, two links
        expect(controls.map((el) => el.getAttribute('aria-label') ?? el.textContent)).toEqual(['PMS', SIDEBAR_TOGGLE.expand, 'Tasks', 'Goals']);
        for (const el of controls) {
          if (el.tagName === 'A' || el.dataset['compact'] === undefined) expect(el.dataset['collapsed']).toBe('true');
          if (el.tagName === 'BUTTON') expect(el.textContent).toBe('');
          await act(async () => {
            fireEvent.keyDown(document.body, { key: 'Tab' });
            el.focus();
          });
          const tip = await screen.findByRole('tooltip');
          expect(tip.dataset['placement']).toBe('right');
          await act(async () => {
            el.blur();
          });
        }
      });

      it('keeps the pinned sidebar as it was: the words are in every item, and there are no tooltips', () => {
        window.localStorage.setItem(NAV_STORAGE_KEY, PINNED);
        render(signedIn());
        expect(sidebar().textContent).toContain('Tasks');
        // the pin button is an icon beside the mark, named by its label: it draws no words of its own
        expect(screen.getByRole('button', { name: SIDEBAR_TOGGLE.collapse }).textContent).toBe('');
        expect(screen.queryByRole('tooltip')).toBeNull();
      });

      it('has a scroller that never scrolls sideways, and only up and down when the items do not fit the height (the kit\'s ScrollArea)', async () => {
        const scroll = rule(await css(), '.scroll');
        expect(scroll).toMatch(/min-block-size:\s*0;/);
        expect(scroll).toMatch(/min-inline-size:\s*0;/);
        const area = await scrollAreaCss();
        expect(area).toMatch(/overflow:\s*hidden auto;/);
        expect(area).toMatch(/scrollbar-width:\s*none;/);
      });

      it('shows no native scrollbar anywhere, in the rail or open: the ScrollArea draws its own thumb over the content', async () => {
        const area = await scrollAreaCss();
        expect(area).toMatch(/\.view::-webkit-scrollbar\s*{\s*display:\s*none;/);
      });

      it("makes the rail's body exactly one square wide: 44 + 8 each side + the 1 px edge", async () => {
        const source = await css();
        expect(source).toMatch(/\[data-nav="collapsed"\]\s*{\s*--layout-sidebar-size:\s*calc\(var\(--size-control-touch\) \+ var\(--space-4\) \+ var\(--size-border\)\);/);
        expect(rule(source, '.sidebar')).toMatch(/box-sizing:\s*border-box;/);
        expect(rule(source, '.sidebar')).toMatch(/border-inline-end:\s*var\(--size-border\) solid/);
        expect(rule(source, '.body')).toMatch(/padding-inline:\s*var\(--space-2\);/);
      });

      it('gives the mark and the pin button a square, and the stand-ins the square\'s height, in the rail, so nothing moves when the items arrive', async () => {
        const source = await css();
        const brand = /\.brand\[data-collapsed="true"\]\s*{([^}]*)}/.exec(source)?.[1] ?? '';
        expect(brand).toMatch(/inline-size:\s*var\(--size-control-touch\);/);
        expect(brand).toMatch(/min-block-size:\s*var\(--size-control-touch\);/);
        expect(/\.root\[data-nav="collapsed"\] \.pendingRow\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/min-block-size:\s*var\(--size-control-touch\);/);
        const pin = /\.pin\[data-compact="true"\],\s*\.root\[data-nav="collapsed"\] \.pendingButton\s*{([^}]*)}/.exec(source)?.[1] ?? '';
        expect(pin).toMatch(/min-inline-size:\s*var\(--size-control-touch\);/);
        expect(pin).toMatch(/min-block-size:\s*var\(--size-control-touch\);/);
      });

      it('adds no motion in the rail: the stylesheet moves only the scrim and the panel, by opacity and transform', async () => {
        const source = await css();
        expect(source).not.toMatch(/\.brandName\s*{[^}]*transition/);
      });
    });

    it('goes back to icons on unpin, and forgets the choice', () => {
      window.localStorage.setItem(NAV_STORAGE_KEY, PINNED);
      render(signedIn());
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: SIDEBAR_TOGGLE.collapse }));
      });
      expect(root().dataset['nav']).toBe('collapsed');
      expect(window.localStorage.getItem(NAV_STORAGE_KEY)).toBeNull();
    });

    it('paints the remembered shape from the very first render, so nothing shifts when the page loads', () => {
      // no effect has run: render once, synchronously, and read the DOM as the first paint would
      const rail = renderToStaticMarkup(signedIn());
      expect(rail).toContain('data-nav="collapsed"');
      expect(rail).toContain('data-collapsed="true"');
      window.localStorage.setItem(NAV_STORAGE_KEY, PINNED);
      const pinned = renderToStaticMarkup(signedIn());
      expect(pinned).toContain('data-nav="expanded"');
      expect(pinned).toContain('data-collapsed="false"');
    });

    it('is the same shape a new shell paints, so moving between pages keeps it', () => {
      const first = render(signedIn());
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: SIDEBAR_TOGGLE.expand }));
      });
      first.unmount();
      render(signedIn());
      expect(root().dataset['nav']).toBe('expanded');
    });

    it('is the icon rail, without a word, where storage is blocked', () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      render(signedIn());
      expect(root().dataset['nav']).toBe('collapsed');
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: SIDEBAR_TOGGLE.expand }));
      });
      expect(root().dataset['nav']).toBe('expanded'); // for this visit
    });

    it('leaves the narrow screen\'s panel expanded: only the fixed sidebar is ever a rail', async () => {
      window.localStorage.setItem(NAV_STORAGE_KEY, '1');
      viewport.set(false);
      render(signedIn());
      expect(root().dataset['nav']).toBe('expanded');
      await act(async () => {
        fireEvent.click(menuButton());
      });
      const panel = await screen.findByRole('dialog', { name: NAV_MENU.list });
      expect(within(panel).getByRole('navigation', { name: 'Main' }).dataset['collapsed']).toBe('false');
      expect(within(panel).queryByRole('button', { name: SIDEBAR_TOGGLE.expand })).toBeNull();
    });

    it('holds the pin button\'s place while the session loads, so the brand row never changes height', () => {
      render(h(AppShell, { variant: 'pending', homeHref: '/tasks' }));
      expect(document.querySelector('[class*="brandRow"] [class*="pendingButton"]')).not.toBeNull();
      expect(screen.queryByRole('button', { name: SIDEBAR_TOGGLE.expand })).toBeNull();
    });

    it('has no tour or Help row in the foot: the person block is its only content, which is what lets the sidebar fit 800 high with Admin open', () => {
      render(signedIn());
      const footer = document.querySelector('[class*="footer"]') as HTMLElement;
      expect([...footer.children].map((child) => (child as HTMLElement).dataset['person'])).toEqual(['sidebar']);
    });

    it('puts the pin button in the brand row beside the mark when pinned open, as a compact icon button with a tooltip and an accessible name', async () => {
      window.localStorage.setItem(NAV_STORAGE_KEY, PINNED);
      render(signedIn());
      const row = document.querySelector('[class*="brandRow"]') as HTMLElement;
      const pin = within(row).getByRole('button', { name: SIDEBAR_TOGGLE.collapse });
      expect(within(row).getByRole('link', { name: 'PMS' })).toBeTruthy();
      expect(pin.dataset['compact']).toBe('false');
      expect(pin.querySelector('svg')).not.toBeNull();
      await act(async () => {
        fireEvent.keyDown(document.body, { key: 'Tab' });
        pin.focus();
      });
      expect((await screen.findByRole('tooltip')).textContent).toBe(SIDEBAR_TOGGLE.collapse);
    });

    it('keeps the pin button in the rail, under the mark, so a touch screen can still pin the menu', async () => {
      render(signedIn());
      const row = document.querySelector('[class*="brandRow"]') as HTMLElement;
      const pin = within(row).getByRole('button', { name: SIDEBAR_TOGGLE.expand });
      expect(pin.dataset['compact']).toBe('true');
      expect(await css()).toMatch(/\.root\[data-nav="collapsed"\] \.brandRow\s*{[^}]*flex-direction:\s*column;/);
    });
  });

  describe('the icon rail opens over the page', () => {
    const sidebar = () => document.querySelector('[data-component="sidebar"]') as HTMLElement;
    const tick = async (ms: number) => {
      await act(async () => {
        vi.advanceTimersByTime(ms);
      });
    };
    const enter = (pointerType = 'mouse') =>
      act(() => {
        fireEvent.pointerEnter(sidebar(), { pointerType });
      });
    const leave = (pointerType = 'mouse') =>
      act(() => {
        fireEvent.pointerLeave(sidebar(), { pointerType });
      });
    const open = () => sidebar().dataset['peek'] === 'true';
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('waits 150 ms after the pointer comes onto it before it opens, and 250 ms after it leaves before it closes', async () => {
      expect([PEEK_OPEN_DELAY, PEEK_CLOSE_DELAY]).toEqual([150, 250]);
      render(signedIn());
      await enter();
      await tick(PEEK_OPEN_DELAY - 1);
      expect(open()).toBe(false);
      await tick(1);
      expect(open()).toBe(true);
      await leave();
      await tick(PEEK_CLOSE_DELAY - 1);
      expect(open()).toBe(true);
      await tick(1);
      expect(open()).toBe(false);
    });

    it('opens nothing for a pointer that only passes across, and stays open for one that slips off and back', async () => {
      render(signedIn());
      await enter();
      await tick(PEEK_OPEN_DELAY - 50);
      await leave();
      await tick(PEEK_OPEN_DELAY);
      expect(open()).toBe(false);
      await enter();
      await tick(PEEK_OPEN_DELAY);
      expect(open()).toBe(true);
      await leave();
      await tick(PEEK_CLOSE_DELAY - 50);
      await enter();
      await tick(PEEK_CLOSE_DELAY);
      expect(open()).toBe(true);
    });

    it('shows the items with their words and no tooltips while it is open, and goes back to the squares when it closes', async () => {
      render(signedIn());
      expect(screen.getByRole('link', { name: 'Goals' }).textContent).toBe('');
      await enter();
      await tick(PEEK_OPEN_DELAY);
      expect(screen.getByRole('link', { name: 'Goals' }).textContent).toBe('Goals');
      expect(sidebar().textContent).toContain('Performance');
      expect(screen.getByRole('navigation', { name: 'Main' }).dataset['collapsed']).toBe('false');
      expect(screen.queryByRole('tooltip')).toBeNull();
      await leave();
      await tick(PEEK_CLOSE_DELAY);
      expect(screen.getByRole('link', { name: 'Goals' }).textContent).toBe('');
    });

    it('does not move the page: the shell stays the rail, so the column keeps the rail\'s inset, and the sidebar alone is wider', async () => {
      render(signedIn());
      await enter();
      await tick(PEEK_OPEN_DELAY);
      expect(root().dataset['nav']).toBe('collapsed'); // --layout-sidebar-size, which the column and the bars read, is the rail's
      expect(sidebar().dataset['collapsed']).toBe('true');
      expect(sidebar().dataset['peek']).toBe('true');
    });

    it('keeps every link in place as it opens: the same elements, so keyboard focus is not lost', async () => {
      render(signedIn());
      const links = screen.getAllByRole('link');
      await enter();
      await tick(PEEK_OPEN_DELAY);
      expect(screen.getAllByRole('link').every((link, index) => link === links[index])).toBe(true);
    });

    it('opens on keyboard focus, and closes 250 ms after focus moves out of it', async () => {
      render(signedIn());
      await act(async () => {
        fireEvent.keyDown(document.body, { key: 'Tab' });
        screen.getByRole('link', { name: 'Goals' }).focus();
      });
      await tick(PEEK_OPEN_DELAY);
      expect(open()).toBe(true);
      await act(async () => {
        screen.getByRole('link', { name: 'Goals' }).blur();
      });
      await tick(PEEK_CLOSE_DELAY);
      expect(open()).toBe(false);
    });

    it('stays open while the pointer or the focus is still inside, whichever has left', async () => {
      render(signedIn());
      await act(async () => {
        fireEvent.keyDown(document.body, { key: 'Tab' });
        screen.getByRole('link', { name: 'Goals' }).focus();
      });
      await enter();
      await tick(PEEK_OPEN_DELAY);
      await leave();
      await tick(PEEK_CLOSE_DELAY * 2);
      expect(open()).toBe(true); // focus is still in it
    });

    it('closes on Escape at once, and for a link that was followed, and stays closed until the pointer has left and come back', async () => {
      render(signedIn());
      await enter();
      await tick(PEEK_OPEN_DELAY);
      await act(async () => {
        fireEvent.keyDown(screen.getByRole('link', { name: 'Goals' }), { key: 'Escape' });
      });
      expect(open()).toBe(false);
      await tick(PEEK_OPEN_DELAY * 3); // the pointer never left, so it does not open again
      expect(open()).toBe(false);
      await leave();
      await enter();
      await tick(PEEK_OPEN_DELAY);
      expect(open()).toBe(true);
      await act(async () => {
        fireEvent.click(screen.getByRole('link', { name: 'Goals' }));
      });
      expect(open()).toBe(false);
    });

    it('has no hover when it is pinned open: nothing opens, and nothing is wider', async () => {
      window.localStorage.setItem(NAV_STORAGE_KEY, '0');
      render(signedIn());
      await enter();
      await tick(PEEK_OPEN_DELAY * 4);
      expect(open()).toBe(false);
      expect(root().dataset['nav']).toBe('expanded');
    });

    it('closes when the sidebar is pinned open from inside it', async () => {
      render(signedIn());
      await enter();
      await tick(PEEK_OPEN_DELAY);
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: SIDEBAR_TOGGLE.expand }));
      });
      expect(open()).toBe(false);
      expect(root().dataset['nav']).toBe('expanded');
    });

    it('ignores a touch, which has no hover: the pin button is the way in on a touch screen', async () => {
      render(signedIn());
      await enter('touch');
      await tick(PEEK_OPEN_DELAY * 4);
      expect(open()).toBe(false);
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: SIDEBAR_TOGGLE.expand }));
      });
      expect(root().dataset['nav']).toBe('expanded');
    });

    it('does not open on a narrow screen, where the panel is the sidebar, nor in the minimal frame', async () => {
      viewport.set(false);
      render(signedIn());
      expect(document.querySelector('[data-component="sidebar"]')).toBeNull();
      cleanup();
      viewport.set(true);
      render(h(AppShell, { variant: 'minimal', homeHref: '/' }, 'x'));
      expect(document.querySelector('[data-component="sidebar"]')).toBeNull();
    });

    describe('with an Admin item', () => {
      const ADMIN_NAV = h(RoleNav, {
        groups: [
          ...GROUPS,
          {
            id: 'org',
            label: 'Organisation',
            items: [
              {
                id: 'admin',
                label: 'Admin',
                icon: 'settings' as const,
                items: [
                  { id: 'people', label: 'People', href: '/people', icon: 'users' as const },
                  { id: 'departments', label: 'Departments', href: '/people?view=departments', icon: 'building' as const },
                ],
              },
            ],
          },
        ],
        current: { id: 'tasks', at: 'page' },
      });
      const admin = () => screen.getByRole('button', { name: 'Admin' });
      const keyboardFocus = (el: HTMLElement) =>
        act(async () => {
          fireEvent.keyDown(document.body, { key: 'Tab' });
          el.focus();
        });

      it('keeps the Admin button, the same element with its focus, as the rail opens over the page and as it closes', async () => {
        render(signedIn({ nav: ADMIN_NAV }));
        const button = admin();
        await keyboardFocus(button);
        await tick(PEEK_OPEN_DELAY);
        expect(open()).toBe(true);
        expect(admin()).toBe(button); // not replaced: a focused item must not lose its focus as its words arrive
        expect(document.activeElement).toBe(button);
        expect(button.textContent).toContain('Admin');
        expect(button.getAttribute('aria-expanded')).toBe('false');
        expect(button.getAttribute('aria-haspopup')).toBe('false'); // a disclosure here, not a flyout: it must not hold the overlay open
      });

      it('does not hold the overlay open for an open Admin group, which is a disclosure and not a popup', async () => {
        render(signedIn({ nav: ADMIN_NAV }));
        await enter();
        await tick(PEEK_OPEN_DELAY);
        await act(async () => {
          fireEvent.click(admin());
        });
        expect(admin().getAttribute('aria-expanded')).toBe('true');
        await act(async () => {
          admin().blur(); // a mouse press leaves no visible focus in a browser; happy-dom cannot say, so it is let go here
        });
        await leave();
        await tick(PEEK_CLOSE_DELAY);
        expect(open()).toBe(false);
      });

      it('after a link under Admin is followed from the keyboard, closes the overlay, puts focus back on the Admin button, and opens again once both have left', async () => {
        render(signedIn({ nav: ADMIN_NAV }));
        await enter();
        await tick(PEEK_OPEN_DELAY);
        await act(async () => {
          fireEvent.click(admin());
        });
        const link = screen.getByRole('link', { name: 'People' });
        await keyboardFocus(link);
        await act(async () => {
          fireEvent.click(link); // Enter on a link: the press closes the overlay, and the group goes with it
        });
        expect(open()).toBe(false);
        expect(screen.queryByRole('link', { name: 'People' })).toBeNull();
        expect(document.activeElement).toBe(admin()); // not the page's body
        await leave();
        await act(async () => {
          admin().blur();
        });
        await enter();
        await tick(PEEK_OPEN_DELAY);
        expect(open()).toBe(true); // a stale "focus is inside" must not keep it shut
      });
    });

    it('lays the open rail over the page without a scrim, above the top bar, with a shadow; and moves nothing but opacity', async () => {
      const source = await css();
      const peek = rule(source, '.sidebar[data-peek="true"]');
      expect(peek).toMatch(/inline-size:\s*calc\(var\(--space-16\) \* 4\);/);
      expect(peek).toMatch(/z-index:\s*var\(--z-dialog\);/);
      expect(peek).toMatch(/box-shadow:\s*var\(--shadow-2\);/);
      // the page's inset is the rail's whatever the sidebar's own width is: the width is not read from --layout-sidebar-size here
      expect(source).not.toMatch(/data-peek="true"\][^{]*{[^}]*--layout-sidebar-size/);
      expect(source).not.toMatch(/data-peek[^{]*{[^}]*(transition|transform|animation|width|margin)/);
    });
  });

  describe("the narrow screen's panel", () => {
    const narrow = () => viewport.set(false);
    const open = async () => {
      await act(async () => {
        menuButton().focus(); // as a press does in a browser: the panel gives focus back to where it was
        fireEvent.click(menuButton());
      });
      return screen.findByRole('dialog', { name: NAV_MENU.list });
    };

    it('has no sidebar, one Menu button and the avatar at the bar\'s end below 1024 px; the navigation is not in the page', () => {
      narrow();
      render(signedIn());
      expect(document.querySelector('[data-component="sidebar"]')).toBeNull();
      expect(screen.queryByRole('navigation')).toBeNull();
      expect(menuButton().getAttribute('aria-expanded')).toBe('false');
      expect(menuButton().closest('header')).toBe(screen.getByRole('banner'));
      expect(screen.getByRole('button', { name: 'Person' }).dataset['person']).toBe('bar');
      expect(screen.getAllByRole('button', { name: 'Person' })).toHaveLength(1);
      expect(within(screen.getByRole('banner')).getByText('Tasks')).toBeTruthy(); // the section's name
    });

    it('opens over the page on press, with the same links in the same order, the current one marked and focused', async () => {
      narrow();
      render(signedIn());
      const panel = await open();
      expect(menuButton().getAttribute('aria-expanded')).toBe('true');
      const links = within(panel).getAllByRole('link').map((a) => [a.getAttribute('href'), a.getAttribute('aria-current'), a.closest('nav') === null ? 'brand' : 'nav']);
      expect(links).toEqual([
        ['/tasks', null, 'brand'],
        ['/tasks', 'page', 'nav'],
        ['/goals', null, 'nav'],
      ]);
      expect(within(panel).getByRole('link', { name: 'PMS' })).toBeTruthy();
      expect(document.activeElement).toBe(within(panel).getByRole('link', { name: 'Tasks' }));
      expect(within(panel).getByRole('button', { name: PANEL_CLOSE })).toBeTruthy();
    });

    it('takes the page out of reach while it is open: inert or hidden from assistive tech, and its scroll is held', async () => {
      narrow();
      render(signedIn());
      await open();
      // React Aria marks the page's top-level container inert (or aria-hidden), not each element in it
      expect(document.querySelector('main')?.closest('[inert], [aria-hidden="true"]')).not.toBeNull();
      expect(document.documentElement.style.overflow).toBe('hidden');
    });

    it('closes on Escape and gives focus back to the Menu button', async () => {
      narrow();
      render(signedIn());
      const panel = await open();
      await act(async () => {
        fireEvent.keyDown(within(panel).getByRole('link', { name: 'Tasks' }), { key: 'Escape' });
      });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(menuButton().getAttribute('aria-expanded')).toBe('false');
      await waitFor(() => expect(document.activeElement).toBe(menuButton()));
      expect(document.querySelector('main')?.closest('[inert], [aria-hidden="true"]')).toBeNull(); // the page is back
    });

    it('names its icon-only buttons in a tooltip as well: Menu on the bar, and Close menu in the panel', async () => {
      narrow();
      render(signedIn());
      const tip = (): string | undefined => document.querySelector<HTMLElement>('[data-component="tooltip"]')?.textContent ?? undefined;
      const byKeyboard = (el: HTMLElement): void => {
        act(() => void fireEvent.keyDown(document.body, { key: 'Tab' }));
        act(() => el.focus());
      };
      byKeyboard(menuButton());
      expect(tip()).toBe(NAV_MENU.button);
      const panel = await open();
      byKeyboard(within(panel).getByRole('button', { name: PANEL_CLOSE }));
      expect(tip()).toBe(PANEL_CLOSE);
    });

    it('closes on a press of the scrim', async () => {
      narrow();
      render(signedIn());
      const panel = await open();
      const scrim = panel.parentElement?.parentElement;
      if (!scrim) throw new Error('no scrim');
      await act(async () => {
        fireEvent.pointerDown(scrim, { button: 0, pointerType: 'mouse' });
        fireEvent.pointerUp(scrim, { button: 0, pointerType: 'mouse' });
        fireEvent.click(scrim);
      });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('closes from its own button, and from following a link, which navigates inside the app', async () => {
      narrow();
      const navigate = vi.fn();
      render(h(RouterProvider, { navigate, children: signedIn() }));
      let panel = await open();
      await act(async () => {
        fireEvent.click(within(panel).getByRole('button', { name: PANEL_CLOSE }));
      });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      panel = await open();
      await act(async () => {
        fireEvent.click(within(panel).getByRole('link', { name: 'Goals' }));
      });
      expect(navigate).toHaveBeenCalledWith('/goals', undefined);
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('closes when the window is widened past the breakpoint, and the sidebar takes its place', async () => {
      narrow();
      render(signedIn());
      await open();
      await act(async () => {
        viewport.set(true);
      });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(document.querySelector('[data-component="sidebar"]')).not.toBeNull();
      expect(screen.getByRole('navigation', { name: 'Main' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: NAV_MENU.button })).toBeNull();
    });

    it('gives its context to what it holds: the navigation sees a panel, the footer none of the collapse control', async () => {
      narrow();
      const seen: boolean[] = [];
      const Probe = () => {
        seen.push(useShell().panel);
        return null;
      };
      render(signedIn({ nav: h('nav', { 'aria-label': 'Main' }, h(Probe)) }));
      await open();
      expect(seen).toContain(true);
    });

    it('slides from the start edge over a scrim by transform and opacity alone, quicker out than in', async () => {
      const source = await css();
      const panelRule = /\.panel\s*{([^}]*)}/.exec(source)?.[1] ?? '';
      expect(panelRule).toMatch(/inset-inline-start:\s*0;/);
      expect(panelRule).toMatch(/transition-property:\s*opacity, transform;/);
      expect(panelRule).toMatch(/transition-duration:\s*var\(--motion-slow\);/);
      expect(source).toMatch(/\.panel\[data-entering\],\s*\.panel\[data-exiting\]\s*{[^}]*transform:\s*translateX\(-100%\);/);
      expect(source).toMatch(/\.panel\[data-exiting\]\s*{[^}]*transition-duration:\s*var\(--motion-base\);/);
      expect(/\.scrim\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/background-color:\s*var\(--color-scrim\);/);
    });
  });

  describe('geometry (11 §8.2, §11.4, §11.7)', () => {
    it('wraps every rule in the components layer', async () => {
      expect((await css()).trim().startsWith('@layer components {')).toBe(true);
    });

    it("pads <main>'s end by the notice bar's and a form's fixed action bar's measured sizes (rule 6; AG-00's fixed bar)", async () => {
      expect(rule(await css(), '.main')).toMatch(/padding-block-end:\s*calc\(var\(--dock-size, 0px\) \+ var\(--dock-offset, 0px\)\);/);
    });

    it('keeps a focused element clear of the sticky header, the notice bar and a form\'s action bar (2.4.11)', async () => {
      expect(rule(await css(), ':global(html)')).toMatch(/scroll-padding-block:\s*var\(--header-size, 0px\) calc\(var\(--dock-size, 0px\) \+ var\(--dock-offset, 0px\)\);/);
    });

    it('makes the top bar sticky with a 56 px floor: 10 + 36 + 9 + the 1 px hairline', async () => {
      const source = await css();
      const header = rule(source, '.topbar');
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
      expect(rule(source, '.main')).toMatch(/padding-inline:\s*var\(--space-page\);/);
    });

    describe("the content column's insets", () => {
      it('is as wide as the sidebar is, set in CSS from the collapsed state and only from 1024 px: 256 expanded, 61 in the rail (a 44 square, 8 each side and the edge)', async () => {
        const source = await css();
        expect(rule(source, '.root')).toMatch(/--layout-sidebar-size:\s*0px;/);
        expect(source).toMatch(/@media \(width >= 1024px\)\s*{\s*\.root:is\(\[data-variant="signed-in"\], \[data-variant="pending"\]\)\s*{\s*--layout-sidebar-size:\s*calc\(var\(--space-16\) \* 4\);\s*}/);
        expect(source).toMatch(/\[data-nav="collapsed"\]\s*{\s*--layout-sidebar-size:\s*calc\(var\(--size-control-touch\) \+ var\(--space-4\) \+ var\(--size-border\)\);/);
      });

      it('keeps the column clear of the fixed sidebar, which takes exactly that width', async () => {
        const source = await css();
        expect(rule(source, '.column')).toMatch(/margin-inline-start:\s*var\(--layout-sidebar-size\);/);
        const sidebar = rule(source, '.sidebar');
        expect(sidebar).toMatch(/position:\s*fixed;/);
        expect(sidebar).toMatch(/inline-size:\s*var\(--layout-sidebar-size\);/);
        expect(sidebar).toMatch(/inset-inline-start:\s*0;/);
      });

      it("starts the notice bar and a form's fixed action bar where the column starts, so neither slides under the sidebar", async () => {
        const source = await css();
        const inset = /\.root :global\(\[data-component="notice-bar"\]\),\s*\.root :global\(\[data-component="action-bar"\]\[data-position="fixed-bottom"\]\)\s*{([^}]*)}/.exec(source)?.[1] ?? '';
        expect(inset).toMatch(/inset-inline-start:\s*var\(--layout-sidebar-size, 0px\);/);
      });

      it('is none in the minimal frame and on a narrow screen, where the page has the whole width', async () => {
        const source = await css();
        expect(rule(source, '.root')).toMatch(/--layout-sidebar-size:\s*0px;/);
        expect(source).not.toMatch(/data-variant="minimal"/);
      });
    });
  });

  describe('the pinned sidebar fits without scrolling from 800 high (ui-standards 3.7b)', () => {
    /** A token's px value, with aliases followed, from the generated tokens. */
    async function tokens(): Promise<(name: string) => number> {
      const source = await readCss(new URL('../tokens.css', import.meta.url));
      const value = (name: string): number => {
        const raw = new RegExp(`${name}:\\s*([^;]+);`).exec(source)?.[1]?.trim() ?? '';
        const alias = /^var\((--[\w-]+)\)$/.exec(raw)?.[1];
        return alias === undefined ? Number.parseFloat(raw) : value(alias);
      };
      return value;
    }
    const pxOf = (px: (name: string) => number, declaration: string): number =>
      [...declaration.matchAll(/var\((--[\w-]+)\)/g)].reduce((sum, m) => sum + px(m[1] ?? ''), 0);
    const prop = (block: string, name: string): string => new RegExp(`(?:^|[\\s;])${name}:\\s*([^;]+);`).exec(block)?.[1] ?? '';

    it('adds up, from the tokens each part uses, to no more than 800: brand, three groups of eight items, and the foot', async () => {
      const px = await tokens();
      const shell = await css();
      const nav = await readCss(new URL('../RoleNav/RoleNav.module.css', import.meta.url));
      const body = rule(shell, '.body');
      const padding = pxOf(px, prop(body, 'padding-block')) * 2;               // the first value (12) twice: top and bottom
      const gap = pxOf(px, prop(body, 'gap'));
      const brand = pxOf(px, prop(rule(shell, '.brandRow'), 'min-block-size'));
      const item = pxOf(px, prop(rule(nav, '.link'), 'min-block-size'));
      const itemGap = pxOf(px, prop(rule(nav, '.items'), 'gap'));
      const groupGap = pxOf(px, prop(rule(nav, '.groups'), 'gap'));
      const heading = pxOf(px, prop(rule(nav, '.heading'), 'min-block-size'));
      const headingGap = pxOf(px, prop(rule(nav, '.group'), 'gap'));
      // the largest menu: Performance (6 items), Insights (1), Organisation (Admin, closed: 1)
      const group = (items: number): number => heading + headingGap + items * item + (items - 1) * itemGap;
      const menu = group(6) + group(1) + group(1) + 2 * groupGap;
      // the foot is the person block alone (the tour and Help are in the person menu): 8 padding each side around a name line and a role line
      const person = px('--space-2') * 2 + px('--text-ui-lh') + px('--text-xs-lh');
      const total = padding + brand + gap + menu + gap + person;
      expect(total).toBe(576);                                                 // 24 + 40 + 12 + 436 + 12 + 52: every part was found, none read as 0
      // with Admin open the menu is taller still: SidebarFit.test.ts adds that case up
      expect(total).toBeLessThanOrEqual(800);
      expect(800 - total).toBeGreaterThanOrEqual(px('--space-12'));          // and with room to spare: 48
    });

    it('scrolls the menu in the kit\'s ScrollArea on a shorter screen, with the foot kept in view', async () => {
      const shell = await css();
      expect(rule(shell, '.scroll')).toMatch(/flex:\s*1 1 auto;\s*min-block-size:\s*0;/);
      expect(rule(shell, '.footer')).toMatch(/flex:\s*none;/);
    });
  });
});
