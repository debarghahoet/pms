// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { type ReactNode, createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Banner } from '../Banner/Banner.tsx';
import { Notice } from '../Banner/Notice.tsx';
import { RouterProvider } from 'react-aria-components';
import { RoleNav } from '../RoleNav/RoleNav.tsx';
import { SidebarItem } from '../RoleNav/SidebarItem.tsx';
import { AppShell, type AppShellProps, HEADER_SIZE_PROPERTY, MAIN_ID, SKIP_LINK_TEXT } from './AppShell.tsx';
import { NAV_MENU, NAV_STORAGE_KEY, PANEL_CLOSE, SIDEBAR_TOGGLE, useShell } from './shell.ts';

/** The module's source, read from disk: Vitest turns a CSS import into an empty module. */
async function css(): Promise<string> {
  const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  const source = await fs.readFile(`${root}${decodeURIComponent(new URL('./AppShell.module.css', import.meta.url).pathname)}`, 'utf8');
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}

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
    render(signedIn());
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

  it("names the current section at the top bar's start, as a label and not a heading, so the page's h1 stays the only one", () => {
    render(signedIn({ section: 'Goals' }));
    const header = screen.getByRole('banner');
    expect(within(header).getByText('Goals').tagName).toBe('P');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(within(header).queryByRole('heading')).toBeNull();
  });

  it('has no navigation in the minimal variant, for sign-in and outcome pages, and "PMS" in its bar', () => {
    render(h(AppShell, { variant: 'minimal', homeHref: '/tasks' }, h('h1', null, 'Sign in')));
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByRole('link', { name: 'PMS' }).closest('header')).not.toBeNull();
    expect(root().getAttribute('data-variant')).toBe('minimal');
    expect(document.querySelector('[data-component="sidebar"]')).toBeNull();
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

  it('orders the frame: skip link, sidebar, then the content column (banners, top bar, main), then the notice bar, which is out of flow', () => {
    render(
      signedIn({
        banners: h(Banner, { kind: 'environment', children: 'A banner' }),
        notice: h(Notice, { kind: 'network', children: 'A notice' }),
      }),
    );
    const parts = [...root().children].map((n) => n.getAttribute('data-component') ?? n.tagName);
    expect(parts).toEqual(['A', 'sidebar', 'DIV', 'notice-bar']);
    const column = root().children[2] as HTMLElement;
    expect([...column.children].map((n) => n.getAttribute('data-component') ?? n.tagName)).toEqual(['banner-stack', 'HEADER', 'MAIN']);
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
    render(signedIn());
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
    const { unmount } = render(signedIn());
    unmount();
    expect(property(HEADER_SIZE_PROPERTY)).toBe('');
  });

  it('works where the browser has no ResizeObserver, measuring once per render', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    render(signedIn());
    expect(property(HEADER_SIZE_PROPERTY)).toBe('56px');
  });

  describe('the top bar', () => {
    it('puts its state and Help before the person, at its end, and the person in the sidebar on a wide screen', () => {
      render(signedIn({ status: h('span', null, 'State'), help: h('button', { type: 'button' }, 'Help') }));
      const header = screen.getByRole('banner');
      expect(within(header).getByText('State')).toBeTruthy();
      expect(within(header).getByRole('button', { name: 'Help' })).toBeTruthy();
      expect(within(header).queryByRole('button', { name: 'Person' })).toBeNull();
      expect(screen.getAllByRole('button', { name: 'Person' })).toHaveLength(1);
      expect(screen.getByRole('button', { name: 'Person' }).dataset['person']).toBe('sidebar');
      expect(screen.getByRole('button', { name: 'Person' }).closest('[data-component="sidebar"]')).not.toBeNull();
    });

    it('has no menu button on a wide screen', () => {
      render(signedIn());
      expect(screen.queryByRole('button', { name: NAV_MENU.button })).toBeNull();
    });
  });

  describe('the collapsed sidebar is remembered', () => {
    it('starts expanded, with the labels, and the collapse control names what it does', () => {
      render(signedIn());
      expect(root().dataset['nav']).toBe('expanded');
      expect(screen.getByRole('button', { name: SIDEBAR_TOGGLE.collapse }).getAttribute('aria-expanded')).toBe('true');
    });

    it('collapses to the rail on press, and writes the choice down', () => {
      render(signedIn());
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: SIDEBAR_TOGGLE.collapse }));
      });
      expect(root().dataset['nav']).toBe('collapsed');
      expect(window.localStorage.getItem(NAV_STORAGE_KEY)).toBe('1');
      expect(screen.getByRole('navigation', { name: 'Main' }).dataset['collapsed']).toBe('true');
      expect(screen.getByRole('button', { name: SIDEBAR_TOGGLE.expand }).getAttribute('aria-expanded')).toBe('false');
      // every link keeps its name in the rail
      expect(screen.getByRole('link', { name: 'Goals' })).toBeTruthy();
    });

    describe('the rail holds compact squares', () => {
      const sidebar = () => document.querySelector('[data-component="sidebar"]') as HTMLElement;
      const tourItem = () => h(SidebarItem, { label: 'Take the tour', icon: 'play', onPress: () => {} });

      it('draws the mark alone as a link named "PMS", with a tooltip beside it, and the product word only when expanded', async () => {
        const { unmount } = render(signedIn());
        expect(sidebar().textContent).toContain('Performance');
        unmount();
        window.localStorage.setItem(NAV_STORAGE_KEY, '1');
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
        window.localStorage.setItem(NAV_STORAGE_KEY, '1');
        render(signedIn({ tour: tourItem() }));
        const controls = [...sidebar().querySelectorAll<HTMLElement>('a, button')].filter((el) => el.dataset['person'] === undefined);
        // the mark, two links, the tour, the expand control
        expect(controls.map((el) => el.getAttribute('aria-label') ?? el.textContent)).toEqual(['PMS', 'Tasks', 'Goals', 'Take the tour', SIDEBAR_TOGGLE.expand]);
        for (const el of controls) {
          expect(el.dataset['collapsed']).toBe('true');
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

      it('keeps the expanded sidebar as it was: the words are in every item, and there are no tooltips', () => {
        render(signedIn({ tour: tourItem() }));
        expect(sidebar().textContent).toContain('Tasks');
        expect(screen.getByRole('button', { name: 'Take the tour' }).textContent).toBe('Take the tour');
        expect(screen.getByRole('button', { name: SIDEBAR_TOGGLE.collapse }).textContent).toBe(SIDEBAR_TOGGLE.collapse);
        expect(screen.queryByRole('tooltip')).toBeNull();
      });

      it('has a scroller that never scrolls sideways, and only up and down when the items do not fit the height', async () => {
        const scroll = rule(await css(), '.scroll');
        expect(scroll).toMatch(/overflow-x:\s*hidden;/);
        expect(scroll).toMatch(/overflow-y:\s*auto;/);
        expect(scroll).toMatch(/min-inline-size:\s*0;/);
      });

      it('shows no scrollbar in the rail, where it would clip the squares (the rail still scrolls)', async () => {
        expect(rule(await css(), '.root[data-nav="collapsed"] .scroll')).toMatch(/scrollbar-width:\s*none;/);
      });

      it("makes the rail's body exactly one square wide: 44 + 8 each side + the 1 px edge", async () => {
        const source = await css();
        expect(source).toMatch(/\[data-nav="collapsed"\]\s*{\s*--layout-sidebar-size:\s*calc\(var\(--size-control-touch\) \+ var\(--space-4\) \+ var\(--size-border\)\);/);
        expect(rule(source, '.sidebar')).toMatch(/box-sizing:\s*border-box;/);
        expect(rule(source, '.sidebar')).toMatch(/border-inline-end:\s*var\(--size-border\) solid/);
        expect(rule(source, '.body')).toMatch(/padding-inline:\s*var\(--space-2\);/);
      });

      it('gives the mark a square and the stand-ins and the tour\'s place the square\'s height in the rail, so nothing moves when the items arrive', async () => {
        const source = await css();
        const brand = /\.brand\[data-collapsed="true"\]\s*{([^}]*)}/.exec(source)?.[1] ?? '';
        expect(brand).toMatch(/inline-size:\s*var\(--size-control-touch\);/);
        expect(brand).toMatch(/min-block-size:\s*var\(--size-control-touch\);/);
        expect(/\.root\[data-nav="collapsed"\] \.tourSlot,\s*\.root\[data-nav="collapsed"\] \.pendingRow\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/min-block-size:\s*var\(--size-control-touch\);/);
      });

      it('adds no motion in the rail: the stylesheet moves only the scrim and the panel, by opacity and transform', async () => {
        const source = await css();
        expect(source).not.toMatch(/\.brandName\s*{[^}]*transition/);
      });
    });

    it('opens expanded again on press, and forgets the choice', () => {
      window.localStorage.setItem(NAV_STORAGE_KEY, '1');
      render(signedIn());
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: SIDEBAR_TOGGLE.expand }));
      });
      expect(root().dataset['nav']).toBe('expanded');
      expect(window.localStorage.getItem(NAV_STORAGE_KEY)).toBeNull();
    });

    it('paints the remembered shape from the very first render, so nothing shifts when the page loads', () => {
      window.localStorage.setItem(NAV_STORAGE_KEY, '1');
      // no effect has run: render once, synchronously, and read the DOM as the first paint would
      const html = renderToStaticMarkup(signedIn());
      expect(html).toContain('data-nav="collapsed"');
      expect(html).toContain('data-collapsed="true"');
    });

    it('is the same shape a new shell paints, so moving between pages keeps it', () => {
      const first = render(signedIn());
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: SIDEBAR_TOGGLE.collapse }));
      });
      first.unmount();
      render(signedIn());
      expect(root().dataset['nav']).toBe('collapsed');
    });

    it('expands, without a word, where storage is blocked', () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      render(signedIn());
      expect(root().dataset['nav']).toBe('expanded');
      act(() => {
        fireEvent.click(screen.getByRole('button', { name: SIDEBAR_TOGGLE.collapse }));
      });
      expect(root().dataset['nav']).toBe('collapsed'); // for this visit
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

    it("holds the tour row's place in the foot even while there is no tour to offer, so the foot never changes height", async () => {
      const { rerender } = render(signedIn({ tour: null }));
      const slot = document.querySelector('[class*="tourSlot"]');
      expect(slot).not.toBeNull();
      rerender(signedIn({ tour: h(SidebarItem, { label: 'Take the tour', icon: 'play', onPress: () => {} }) }));
      expect(document.querySelector('[class*="tourSlot"]')).toBe(slot); // the same box: the button arrived inside it
      expect(within(slot as HTMLElement).getByRole('button', { name: 'Take the tour' })).toBeTruthy();
      expect(/\.tourSlot\s*{([^}]*)}/.exec(await css())?.[1]).toMatch(/min-block-size:\s*var\(--size-control-lg\);/);
    });

    it('gives the sidebar\'s footer buttons the rail too', () => {
      window.localStorage.setItem(NAV_STORAGE_KEY, '1');
      render(signedIn({ tour: h(SidebarItem, { label: 'Take the tour', icon: 'play', onPress: () => {} }) }));
      expect(screen.getByRole('button', { name: 'Take the tour' }).dataset['collapsed']).toBe('true');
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
      expect(rule(source, '.main')).toMatch(/padding-inline:\s*var\(--layout-gutter\);/);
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
});
