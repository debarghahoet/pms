// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { type ReactNode, createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Banner } from '../Banner/Banner.tsx';
import { Notice } from '../Banner/Notice.tsx';
import { RouterProvider } from 'react-aria-components';
import { RoleNav } from '../RoleNav/RoleNav.tsx';
import { moduleCss } from '../testing/moduleCss.ts';
import { AppShell, type AppShellProps, HEADER_SIZE_PROPERTY, MAIN_ID, SKIP_LINK_TEXT } from './AppShell.tsx';
import { ShellBell, ShellBellStandIn } from './ShellParts.tsx';
import { NAV_MENU, NAV_STORAGE_KEY, PANEL_CLOSE, SIDEBAR_BUTTON, useShell } from './shell.ts';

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

  it('links "PMS" to the home it is given, once, at the top of the open sidebar', () => {
    window.localStorage.setItem(NAV_STORAGE_KEY, '0');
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
    expect(document.querySelector('[data-component="sidebar"]')).not.toBeNull();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(document.querySelectorAll('[data-component="sidebar"] [aria-hidden="true"] span').length).toBeGreaterThan(5);
    expect(screen.queryByRole('button', { name: SIDEBAR_BUTTON.close })).toBeNull();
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

  describe("the top bar's actions slot and the bell (ui-standards 3.9)", () => {
    const bell = (unread: boolean) =>
      h(ShellBell, { label: `Notifications${unread ? ', 2 unread' : ''}`, tooltip: 'Notifications', unread, panelLabel: 'Notifications', children: () => h('p', null, 'Panel words') });
    const dot = () => document.querySelector('[data-component="bell-dot"]');
    const dotCss = async (): Promise<string> => readCss(new URL('./BellPanel.module.css', import.meta.url));

    it('draws no bar on a wide screen for the actions: the bell is the sidebar\'s item there, so the bar costs no height', () => {
      render(signedIn({ actions: bell(true) }));
      expect(screen.queryByRole('banner')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Notifications, 2 unread' })).toBeNull();
      expect(property(HEADER_SIZE_PROPERTY)).toBe('0px');
    });

    it('draws the bar for a state chip or search on a wide screen, but still not the actions', () => {
      render(signedIn({ actions: bell(true), status: h('span', null, 'Viewing as someone') }));
      const header = screen.getByRole('banner');
      expect(within(header).getByText('Viewing as someone')).toBeTruthy();
      expect(within(header).queryByRole('button', { name: /Notifications/ })).toBeNull();
    });

    it("puts the actions after Help and before the person at the narrow bar's end", () => {
      viewport.set(false);
      const help = (placement: 'sidebar' | 'bar') => h('button', { type: 'button', 'data-help': placement }, 'Help');
      render(signedIn({ actions: bell(true), help }));
      const header = screen.getByRole('banner');
      const names = [...header.querySelectorAll('a, button')].map((el) => el.getAttribute('aria-label') ?? el.textContent);
      expect(names.slice(-3)).toEqual(['Help', 'Notifications, 2 unread', 'Person']);
    });

    it('holds the same bar while the session loads on a narrow screen, so the bar is the same size before and after (the stand-in is hidden)', () => {
      viewport.set(false);
      render(h(AppShell, { variant: 'pending', homeHref: '/tasks', actions: h(ShellBellStandIn) }));
      const header = screen.getByRole('banner');
      expect(header.querySelector('[data-component="shell-bell-standin"]')?.getAttribute('aria-hidden')).toBe('true');
      expect(within(header).queryByRole('link')).toBeNull();
    });

    it('has no bar on a wide screen without a chip or search, as before', () => {
      render(signedIn());
      expect(screen.queryByRole('banner')).toBeNull();
    });

    it('shows unread as a dot hidden from assistive technology (the name carries the count), and no dot when nothing is unread', () => {
      render(bell(true));
      expect(dot()?.getAttribute('aria-hidden')).toBe('true');
      expect(screen.getByRole('button', { name: 'Notifications, 2 unread' }).querySelector('[data-component="bell-dot"]')).not.toBeNull();
      expect(dot()?.textContent).toBe('');
      cleanup();
      render(bell(false));
      expect(dot()).toBeNull();
      expect(screen.getByRole('button', { name: 'Notifications' })).toBeTruthy();
    });

    it("sizes the dot from the icon (well under half of it), out of flow, ringed in the surface; the bell has no hover state of its own", async () => {
      const source = await dotCss();
      const dotRule = rule(source, '.dot');
      expect(dotRule).toMatch(/position:\s*absolute;/);
      expect(dotRule).toMatch(/inline-size:\s*calc\(var\(--size-icon-md\) \* 0\.3\);/);
      expect(dotRule).toMatch(/box-shadow:\s*0 0 0 var\(--space-0-5\) var\(--bell-ring, var\(--color-bg-canvas\)\);/);
      expect(dotRule).toMatch(/pointer-events:\s*none;/);
      expect(rule(source, '.glyph')).toMatch(/position:\s*relative;/);
      const shell = await css();
      expect(rule(shell, '.bell')).toMatch(/position:\s*relative;/);
      expect(shell).not.toMatch(/\.bell[^{]*(:hover)/);
      expect(shell).not.toMatch(/bellBadge/);
    });

    it('opens the popover from the bell on a press, as a named dialog, and Esc closes it and returns focus to the bell', async () => {
      render(bell(true));
      const button = screen.getByRole('button', { name: 'Notifications, 2 unread' });
      expect(button.getAttribute('aria-haspopup')).toBe('dialog');
      expect(screen.queryByRole('dialog')).toBeNull();
      act(() => button.focus());
      fireEvent.keyDown(button, { key: 'Enter' });
      fireEvent.keyUp(button, { key: 'Enter' });
      const dialog = await screen.findByRole('dialog', { name: 'Notifications' });
      expect(within(dialog).getByText('Panel words')).toBeTruthy();
      expect(button.getAttribute('aria-expanded')).toBe('true');
      act(() => fireEvent.keyDown(dialog, { key: 'Escape' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(document.activeElement).toBe(button);
    });

    it('gives its content a way to close the popover', async () => {
      const closing = h(ShellBell, {
        label: 'Notifications',
        tooltip: 'Notifications',
        unread: false,
        panelLabel: 'Notifications',
        children: (close: () => void) => h('button', { type: 'button', onClick: close }, 'Go'),
      });
      render(closing);
      const button = screen.getByRole('button', { name: 'Notifications' });
      act(() => button.focus());
      fireEvent.keyDown(button, { key: 'Enter' });
      fireEvent.keyUp(button, { key: 'Enter' });
      fireEvent.click(await screen.findByRole('button', { name: 'Go' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('grows out of the bell: the popover is hung from the bar, as wide as it, and its motion is a scale and a fade from the bell\'s corner', async () => {
      const source = await dotCss();
      expect(rule(source, '.onBar')).toMatch(/inline-size:\s*var\(--trigger-width\);/);
      expect(rule(source, '.onSidebar')).toMatch(/transform-origin:\s*left top;/);
      const grow = rule(source, '.popover[data-component="popover"][data-entering][data-placement]');
      expect(grow).toMatch(/opacity:\s*0;/);
      expect(grow).toMatch(/transform:\s*scale\(0\.96\);/);
      expect(rule(source, '.onBar .panel')).toMatch(/max-block-size:\s*80svh;/);
      expect(source).not.toMatch(/transition/);
    });
  });

  describe('the sidebar: a floating pill while closed, the full sidebar while open, by a click only (ui-standards 3.7c to 3.7f)', () => {
    /** The remembered choice: open. Nothing stored (or the older 1) is the closed pill. */
    const OPEN = '0';
    const sidebar = () => document.querySelector('[data-component="sidebar"]') as HTMLElement;
    const mark = () => screen.getByRole('button', { name: SIDEBAR_BUTTON.openName });
    const closeButton = () => screen.getByRole('button', { name: SIDEBAR_BUTTON.close });
    const tokens = async (): Promise<(name: string) => number> => {
      const source = await readCss(new URL('../tokens.css', import.meta.url));
      const value = (name: string): number => {
        const raw = new RegExp(`${name}:\\s*([^;]+);`).exec(source)?.[1]?.trim() ?? '';
        const alias = /^var\((--[\w-]+)\)$/.exec(raw)?.[1];
        return alias === undefined ? Number.parseFloat(raw) : value(alias);
      };
      return value;
    };

    it('starts as the pill: the mark is the "Open sidebar" button, the navigation is icons, and there is no close button', () => {
      render(signedIn());
      expect(root().dataset['nav']).toBe('collapsed');
      expect(document.querySelectorAll('[data-component="sidebar"]')).toHaveLength(1);
      expect(sidebar().dataset['collapsed']).toBe('true');
      expect(mark().getAttribute('aria-expanded')).toBe('false');
      expect(screen.getByRole('navigation', { name: 'Main' }).dataset['collapsed']).toBe('true');
      expect(screen.queryByRole('button', { name: SIDEBAR_BUTTON.close })).toBeNull();
      expect(screen.queryByRole('link', { name: 'PMS' })).toBeNull();
    });

    it('holds the mark, the navigation icons, then the person at its foot, in that order, each an icon-only control with a name', () => {
      render(signedIn());
      const controls = [...sidebar().querySelectorAll<HTMLElement>('a, button')];
      expect(controls.map((el) => el.getAttribute('aria-label') ?? el.textContent)).toEqual([SIDEBAR_BUTTON.openName, 'Tasks', 'Goals', 'Person']);
      expect(controls.at(-1)?.closest('[class*="pillFoot"]')).not.toBeNull();
      for (const el of controls.filter((control) => control.tagName === 'A')) expect(el.dataset['collapsed']).toBe('true');
    });

    it('swaps the mark for the open-sidebar icon in the same button: both are drawn and hidden from assistive tech, the name starts with the mark letters', () => {
      render(signedIn());
      const button = mark();
      expect(button.querySelector('[class*="openMark"]')?.textContent).toBe('PMS');
      expect(button.querySelector('[class*="openIcon"] svg')).not.toBeNull();
      for (const part of button.querySelectorAll('[class*="openMark"], [class*="openIcon"]')) expect(part.getAttribute('aria-hidden')).toBe('true');
      expect(button.textContent).toBe('PMS'); // the icon has no words
      // label in name (WCAG 2.5.3): what the mark shows begins the name, and the tooltip names the action
      expect(button.getAttribute('aria-label')).toBe('PMS, open sidebar');
      expect(button.getAttribute('aria-label')?.toLowerCase().startsWith(button.textContent.toLowerCase())).toBe(true);
    });

    it('cross-fades the swap by opacity at --motion-fast, while the pointer or the keyboard focus is on the mark', async () => {
      const source = await css();
      for (const part of ['.openMark, .openIcon']) {
        const body = /\.openMark,\s*\.openIcon\s*{([^}]*)}/.exec(source)?.[1] ?? '';
        expect(part).toBeTruthy();
        expect(body).toMatch(/transition-property:\s*opacity;/);
        expect(body).toMatch(/transition-duration:\s*var\(--motion-fast\);/);
      }
      expect(source).toMatch(/\.openButton\[data-hovered\] \.openMark,\s*\.openButton\[data-focus-visible\] \.openMark\s*{\s*opacity:\s*0;/);
      expect(source).toMatch(/\.openButton\[data-hovered\] \.openIcon,\s*\.openButton\[data-focus-visible\] \.openIcon\s*{\s*opacity:\s*1;/);
      expect(source).toMatch(/\.openIcon\s*{[^}]*opacity:\s*0;/);
    });

    it('names the mark in its tooltip, beside it, and every icon in the pill the same way', async () => {
      render(signedIn());
      for (const el of [mark(), screen.getByRole('link', { name: 'Tasks' })]) {
        await act(async () => {
          fireEvent.keyDown(document.body, { key: 'Tab' });
          el.focus();
        });
        const tip = await screen.findByRole('tooltip');
        expect(tip.dataset['placement']).toBe('right');
        // an icon's tooltip is its name; the mark's tooltip names the action, which ends its name ("PMS, open sidebar")
        if (el === mark()) expect([tip.textContent, el.getAttribute('aria-label')]).toEqual([SIDEBAR_BUTTON.open, SIDEBAR_BUTTON.openName]);
        else expect(tip.textContent).toBe(el.getAttribute('aria-label'));
        await act(async () => {
          el.blur();
        });
      }
    });

    it('opens on a press: the full sidebar with the mark and the product word, the close button, every label; the choice is written down', () => {
      render(signedIn());
      act(() => {
        fireEvent.click(mark());
      });
      expect(root().dataset['nav']).toBe('expanded');
      expect(window.localStorage.getItem(NAV_STORAGE_KEY)).toBe(OPEN);
      expect(document.querySelectorAll('[data-component="sidebar"]')).toHaveLength(1);
      expect(sidebar().dataset['collapsed']).toBe('false');
      expect(sidebar().textContent).toContain('Performance');
      expect(within(sidebar()).getByRole('link', { name: 'PMS' })).toBeTruthy();
      expect(closeButton().getAttribute('aria-expanded')).toBe('true');
      expect(closeButton().textContent).toBe('');
      expect(within(sidebar()).getByRole('link', { name: 'Goals' }).textContent).toBe('Goals');
      expect(screen.getByRole('navigation', { name: 'Main' }).dataset['collapsed']).toBe('false');
      expect(screen.queryByRole('button', { name: SIDEBAR_BUTTON.openName })).toBeNull();
    });

    it('closes on a press of "Close sidebar", back to the pill, and forgets the choice (the key and its values are the ones people already have)', () => {
      window.localStorage.setItem(NAV_STORAGE_KEY, OPEN);
      render(signedIn());
      act(() => {
        fireEvent.click(closeButton());
      });
      expect(root().dataset['nav']).toBe('collapsed');
      expect(window.localStorage.getItem(NAV_STORAGE_KEY)).toBeNull();
      expect(NAV_STORAGE_KEY).toBe('pms.nav.collapsed');
    });

    it('moves keyboard focus with the press: from the mark to the close button, and back', () => {
      render(signedIn());
      mark().focus();
      act(() => {
        fireEvent.click(mark());
      });
      expect(document.activeElement).toBe(closeButton());
      act(() => {
        fireEvent.click(closeButton());
      });
      expect(document.activeElement).toBe(mark());
    });

    it('never opens on hover: pointing at or focusing the pill, the mark and the icons changes nothing, and nothing in the shell listens for it', async () => {
      render(signedIn());
      for (const target of [sidebar(), mark(), screen.getByRole('link', { name: 'Goals' })]) {
        fireEvent.pointerEnter(target, { pointerType: 'mouse' });
        fireEvent.pointerOver(target, { pointerType: 'mouse' });
        fireEvent.mouseEnter(target);
        fireEvent.mouseOver(target);
      }
      await new Promise((resolve) => setTimeout(resolve, 450));
      expect(root().dataset['nav']).toBe('collapsed');
      expect(sidebar().dataset['collapsed']).toBe('true');
      expect(screen.queryByRole('button', { name: SIDEBAR_BUTTON.close })).toBeNull();
      expect(window.localStorage.getItem(NAV_STORAGE_KEY)).toBeNull();
      for (const file of ['./AppShell.tsx', './SidebarBody.tsx', './ShellParts.tsx']) {
        const source = await moduleCss(new URL(file, import.meta.url));
        expect(source, file).not.toMatch(/usePeek|data-peek|onPointerEnter|onMouseEnter|onPointerOver|onMouseOver|onHover/);
      }
    });

    it('paints the remembered shape from the very first render, so nothing shifts or moves when the page loads', () => {
      // no effect has run: render once, synchronously, and read the DOM as the first paint would
      const closed = renderToStaticMarkup(signedIn());
      expect(closed).toContain('data-nav="collapsed"');
      expect(closed).toContain('data-collapsed="true"');
      window.localStorage.setItem(NAV_STORAGE_KEY, OPEN);
      const open = renderToStaticMarkup(signedIn());
      expect(open).toContain('data-nav="expanded"');
      expect(open).toContain('data-collapsed="false"');
      expect(open).toContain('data-moving="false"');
      expect(open).toContain('data-phase="shown"'); // in its end state: nothing animates on first paint
    });

    it('keeps the choice across pages and visits, and still reads the older value 1 as the pill', () => {
      const first = render(signedIn());
      act(() => {
        fireEvent.click(mark());
      });
      first.unmount();
      render(signedIn());
      expect(root().dataset['nav']).toBe('expanded');
      cleanup();
      window.localStorage.setItem(NAV_STORAGE_KEY, '1');
      render(signedIn());
      expect(root().dataset['nav']).toBe('collapsed');
    });

    it('is the pill, and opens for this visit, where storage is blocked', () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      render(signedIn());
      expect(root().dataset['nav']).toBe('collapsed');
      act(() => {
        fireEvent.click(mark());
      });
      expect(root().dataset['nav']).toBe('expanded');
    });

    it("leaves the narrow screen's panel as the open sidebar's look, whatever was remembered: only the fixed sidebar is ever the pill", async () => {
      window.localStorage.setItem(NAV_STORAGE_KEY, '1');
      viewport.set(false);
      render(signedIn());
      expect(root().dataset['nav']).toBe('expanded');
      await act(async () => {
        fireEvent.click(menuButton());
      });
      const panel = await screen.findByRole('dialog', { name: NAV_MENU.list });
      expect(within(panel).getByRole('navigation', { name: 'Main' }).dataset['collapsed']).toBe('false');
      expect(within(panel).getByRole('link', { name: 'PMS' })).toBeTruthy(); // the mark row
      expect(within(panel).getByRole('button', { name: PANEL_CLOSE })).toBeTruthy();
      expect(within(panel).getByRole('button', { name: 'Person' }).dataset['person']).toBe('sidebar'); // the person menu at the foot
      expect(within(panel).queryByRole('button', { name: SIDEBAR_BUTTON.openName })).toBeNull();
    });

    it("holds the mark's and the navigation's places while the session loads, in the pill's shape", () => {
      render(h(AppShell, { variant: 'pending', homeHref: '/tasks' }));
      expect(sidebar().dataset['collapsed']).toBe('true');
      expect(sidebar().querySelector('[class*="pendingMark"]')).not.toBeNull();
      expect(sidebar().querySelectorAll('[class*="pendingRow"]').length).toBeGreaterThan(5);
      expect(screen.queryByRole('button', { name: SIDEBAR_BUTTON.openName })).toBeNull();
    });

    it('has no tour or Help row in the foot: the person block is its only content', () => {
      window.localStorage.setItem(NAV_STORAGE_KEY, OPEN);
      render(signedIn());
      const footer = document.querySelector('[class*="footer"]') as HTMLElement;
      expect([...footer.children].map((child) => (child as HTMLElement).dataset['person'])).toEqual(['sidebar']);
    });

    describe('moves by transform and opacity, each part its own way', () => {
      /** The tokens are in force: the duration the stylesheet gives is read, as a browser without reduced motion would. */
      const withMotion = (): void => {
        const real = window.getComputedStyle.bind(window);
        vi.spyOn(window, 'getComputedStyle').mockImplementation((element: Element, pseudo?: string | null) => {
          const style = real(element, pseudo);
          return new Proxy(style, {
            get: (target, key) => {
              if (key === 'getPropertyValue') return (name: string) => (name === '--motion-slow' ? '200ms' : name === '--motion-base' ? '160ms' : target.getPropertyValue(name));
              const value = Reflect.get(target, key) as unknown;
              return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
            },
          });
        });
      };
      /** The column's left edge follows the sidebar's size, as the stylesheet lays it out. */
      const layoutColumn = (): void => {
        vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
          const left = this.className.includes('column') ? (root().dataset['nav'] === 'collapsed' ? 68 : 256) : 0;
          const height = this.tagName === 'HEADER' ? 56 : 0;
          return { height, width: 0, x: left, y: 0, top: 0, left, right: left, bottom: height, toJSON: () => ({}) } as DOMRect;
        });
      };

      it('opening: both parts are in the page while they cross, the pill leaving (inert, no tour marker) and the panel arriving; the pill goes when it is over', async () => {
        withMotion();
        layoutColumn();
        render(signedIn());
        act(() => {
          fireEvent.click(mark());
        });
        const parts = document.querySelectorAll<HTMLElement>('[data-component="sidebar"]');
        expect(parts).toHaveLength(2);
        const [pill, panel] = [...parts];
        expect(pill?.dataset['collapsed']).toBe('true');
        expect(pill?.dataset['phase']).toBe('hidden');
        expect(pill?.hasAttribute('inert')).toBe(true);
        expect(pill?.getAttribute('aria-hidden')).toBe('true');
        expect(panel?.dataset['phase']).toBe('shown');
        expect(root().dataset['moving']).toBe('true');
        await waitFor(() => expect(document.querySelectorAll('[data-component="sidebar"]')).toHaveLength(1), { timeout: 1000 });
        expect(sidebar().dataset['collapsed']).toBe('false');
        expect(root().dataset['moving']).toBe('false');
      });

      it("opening: the column's new start is set at once and it is drawn back at its old place, then let go (FLIP: 68 to 256 is 188)", async () => {
        withMotion();
        layoutColumn();
        render(signedIn());
        const column = document.querySelector('[class*="column"]') as HTMLElement;
        act(() => {
          fireEvent.click(mark());
        });
        expect(column.dataset['flip']).toBe('run');
        expect(column.dataset['flipDirection']).toBe('open');
        expect(column.style.getPropertyValue('--flip-offset')).toBe('-188px');
        await waitFor(() => expect(column.dataset['flip']).toBeUndefined(), { timeout: 1000 });
        expect(column.style.getPropertyValue('--flip-offset')).toBe('');
      });

      it('closing: the same in reverse, the panel leaving and the pill arriving, the column drawn 188 forward', async () => {
        window.localStorage.setItem(NAV_STORAGE_KEY, OPEN);
        withMotion();
        layoutColumn();
        render(signedIn());
        const column = document.querySelector('[class*="column"]') as HTMLElement;
        act(() => {
          fireEvent.click(closeButton());
        });
        const [pill, panel] = [...document.querySelectorAll<HTMLElement>('[data-component="sidebar"]')];
        expect(pill?.dataset['collapsed']).toBe('true');
        expect(pill?.dataset['phase']).toBe('shown');
        expect(panel?.dataset['phase']).toBe('hidden');
        expect(panel?.hasAttribute('inert')).toBe(true);
        expect(column.dataset['flipDirection']).toBe('closed');
        expect(column.style.getPropertyValue('--flip-offset')).toBe('188px');
        await waitFor(() => expect(document.querySelectorAll('[data-component="sidebar"]')).toHaveLength(1), { timeout: 1000 });
      });

      it('cuts, with nothing left behind, where the motion tokens are 0 (reduced motion): one part at a time, no phases', () => {
        layoutColumn();
        render(signedIn());
        act(() => {
          fireEvent.click(mark());
        });
        expect(document.querySelectorAll('[data-component="sidebar"]')).toHaveLength(1);
        expect(root().dataset['moving']).toBe('false');
        expect((document.querySelector('[class*="column"]') as HTMLElement).dataset['flip']).toBeUndefined();
      });

      it('moves only transform and opacity, by the motion tokens, in every rule of the shell and its navigation', async () => {
        const sources = [await css(), await readCss(new URL('../RoleNav/RoleNav.module.css', import.meta.url)), await readCss(new URL('../../../../apps/pms-web/spa/routing/personMenu.module.css', import.meta.url))];
        let found = 0;
        for (const source of sources) {
          expect(source).not.toMatch(/(^|[\s;{])transition:/);
          expect(source).not.toMatch(/@keyframes|animation/);
          for (const [, value] of source.matchAll(/transition-property:\s*([^;]+);/g)) {
            found += 1;
            expect(value?.trim()).toMatch(/^(none|opacity|transform|opacity, transform)$/);
          }
          for (const [, value] of source.matchAll(/transition-duration:\s*([^;]+);/g)) expect(value?.trim()).toMatch(/^var\(--motion-(fast|base|slow)\);$|^var\(--motion-(fast|base|slow)\)$/);
          for (const [, value] of source.matchAll(/transition-timing-function:\s*([^;]+);/g)) expect(value?.trim()).toMatch(/^var\(--motion-ease(-exit)?\)$/);
        }
        expect(found).toBeGreaterThanOrEqual(6);
      });

      it('slides the panel in over --motion-slow with the entering ease, out over --motion-base with the exit ease, from the start edge; the pill fades by opacity', async () => {
        const source = await css();
        const panel = rule(source, '.sidebar');
        expect(panel).toMatch(/transition-property:\s*transform;/);
        expect(panel).toMatch(/transition-duration:\s*var\(--motion-slow\);/);
        expect(panel).toMatch(/transition-timing-function:\s*var\(--motion-ease\);/);
        const hidden = rule(source, '.sidebar[data-phase="hidden"]');
        expect(hidden).toMatch(/transform:\s*translateX\(-100%\);/);
        expect(hidden).toMatch(/transition-duration:\s*var\(--motion-base\);/);
        expect(hidden).toMatch(/transition-timing-function:\s*var\(--motion-ease-exit\);/);
        expect(rule(source, '[dir="rtl"] .sidebar[data-phase="hidden"]')).toMatch(/translateX\(100%\)/);
        const pill = rule(source, '.pill');
        expect(pill).toMatch(/transition-property:\s*opacity;/);
        expect(pill).toMatch(/transition-duration:\s*var\(--motion-base\);/);
        expect(rule(source, '.pill[data-phase="hidden"]')).toMatch(/opacity:\s*0;/);
      });

      it('glides the column by transform alone: the offset first with no transition, then zero over the sidebar\'s own duration and ease', async () => {
        const source = await css();
        expect(rule(source, '.column[data-flip="start"]')).toMatch(/transform:\s*translateX\(var\(--flip-offset\)\);\s*transition-property:\s*none;/);
        const run = rule(source, '.column[data-flip="run"]');
        expect(run).toMatch(/transform:\s*none;/);
        expect(run).toMatch(/transition-property:\s*transform;/);
        expect(run).toMatch(/transition-duration:\s*var\(--motion-slow\);/);
        const closing = rule(source, '.column[data-flip="run"][data-flip-direction="closed"]');
        expect(closing).toMatch(/transition-duration:\s*var\(--motion-base\);/);
        expect(closing).toMatch(/transition-timing-function:\s*var\(--motion-ease-exit\);/);
        expect(rule(source, '.column')).not.toMatch(/transition/); // at rest the column has none: a page never animates its layout
        expect(source).not.toMatch(/transition-property:[^;]*(width|margin|inset|padding|height|left|right)/);
      });
    });

    describe('geometry, from the tokens the stylesheets use', () => {
      it('starts 12 below staging\'s strip when the strip is shown, and as before (12 from the top) when it is not', async () => {
        const source = await css();
        expect(rule(source, '.pill')).toMatch(/inset-block-start:\s*var\(--space-3\);/); // production: no strip
        const staging = rule(source, '.root:has([data-component="banner"][data-kind="environment"]) .pill');
        expect(staging).toMatch(/--strip-size:\s*calc\(var\(--space-2\) \+ var\(--text-help-lh\) \+ var\(--size-border\)\);/); // 4 + 4, one line of help text, its hairline
        expect(staging).toMatch(/inset-block-start:\s*calc\(var\(--strip-size\) \+ var\(--space-3\)\);/);
        expect(staging).toMatch(/max-block-size:\s*calc\(100svh - var\(--strip-size\) - var\(--space-6\)\);/); // 12 above the bottom edge still
      });

      it('makes the pill 56 wide, 12 in from the top and start edges, with radius 28 (the buttons\' 20 plus the 8 of padding), a 1 border and --shadow-1', async () => {
        const px = await tokens();
        const source = await css();
        const pill = rule(source, '.pill');
        expect(pill).toMatch(/position:\s*fixed;/);
        expect(pill).toMatch(/inset-block-start:\s*var\(--space-3\);/);
        expect(pill).toMatch(/inset-inline-start:\s*var\(--space-3\);/);
        expect(pill).toMatch(/inline-size:\s*var\(--pill-size\);/);
        expect(pill).toMatch(/border:\s*var\(--size-border\) solid var\(--color-border\);/);
        expect(pill).toMatch(/border-radius:\s*var\(--nest-r\);/);
        expect(pill).toMatch(/box-shadow:\s*var\(--shadow-1\);/);
        expect(pill).toMatch(/background-color:\s*var\(--color-bg-canvas\);/);
        expect(pill).not.toMatch(/block-size:\s*100/);   // as tall as its contents, never the window's height
        const button = px('--size-control-lg');
        expect(button).toBe(40);
        expect(px('--space-3')).toBe(12);
        expect(/--pill-size:\s*calc\(var\(--size-control-lg\) \+ var\(--space-4\)\)/.test(source)).toBe(true);
        expect(button + px('--space-4')).toBe(56);                                   // 40 and 8 of padding each side, the 1 border included
        expect(/--nest-r:\s*var\(--radius-sidebar\)/.test(pill)).toBe(true);           // DESIGN.md's rounded.sidebar, the pair sidebar-pill
        expect(px('--radius-sidebar')).toBe(button / 2 + px('--space-2'));
        expect(/--nest-inset:\s*var\(--space-2\)/.test(pill)).toBe(true);
        expect(button / 2 + px('--space-2')).toBe(28);                               // the pill's radius
        expect(28 - px('--space-2')).toBe(20);                                       // the buttons' radius, by the nesting formula
        expect(pill).toMatch(/padding:\s*calc\(var\(--nest-inset\) - var\(--size-border\)\);/);   // 8 from the outer edge, border included
      });

      it('stops 12 above the bottom edge when the window is short: it scrolls its icons inside (the kit\'s ScrollArea), as the foot and the mark stay', async () => {
        const source = await css();
        expect(rule(source, '.pill')).toMatch(/max-block-size:\s*calc\(100svh - var\(--space-6\)\);/);   // 12 above and 12 below
        expect(rule(source, '.scroll[data-pill="true"]')).toMatch(/flex:\s*0 1 auto;/);
        expect(rule(source, '.openButton')).toMatch(/flex:\s*none;/);
        expect(rule(source, '.pillFoot')).toMatch(/flex:\s*none;/);
      });

      it("round buttons: the pill's icons, the mark and the person are 40 with the nested radius", async () => {
        const nav = await readCss(new URL('../RoleNav/RoleNav.module.css', import.meta.url));
        const link = /\.link\[data-collapsed="true"\]\s*{([^}]*)}/.exec(nav)?.[1] ?? '';
        expect(link).toMatch(/inline-size:\s*var\(--size-control-lg\);/);
        expect(link).toMatch(/min-block-size:\s*var\(--size-control-lg\);/);
        expect(link).toMatch(/border-radius:\s*max\(var\(--radius-2\), calc\(var\(--nest-r\) - var\(--nest-inset\)\)\);/);
        const open = rule(await css(), '.openButton');
        expect(open).toMatch(/inline-size:\s*var\(--size-control-lg\);/);
        expect(open).toMatch(/border-radius:\s*max\(var\(--radius-2\), calc\(var\(--nest-r\) - var\(--nest-inset\)\)\);/);
        // the current item: the accent tint and the accent icon, never a bar; the others stay muted
        expect(nav).toMatch(/\.link\[aria-current\]\s*{\s*background-color:\s*var\(--color-accent-subtle-bg\);/);
        expect(nav).toMatch(/\.link\[aria-current\] svg\s*{\s*color:\s*var\(--color-accent\);/);
        expect(/\.link\[data-collapsed="true"\]::before\s*{([^}]*)}/.exec(nav)?.[1]).toMatch(/display:\s*none;/);
      });

      it("starts the page's content the gutter (32) after the pill's end edge (12 + 56), and after the open sidebar's 256", async () => {
        const px = await tokens();
        const source = await css();
        expect(source).toMatch(/\[data-nav="collapsed"\]\s*{\s*--layout-sidebar-size:\s*calc\(var\(--space-3\) \+ var\(--pill-size\)\);/);
        const pillEnd = px('--space-3') + px('--size-control-lg') + px('--space-4');
        expect(pillEnd).toBe(68);
        expect(pillEnd + px('--layout-gutter')).toBe(100);
        expect(256 + px('--layout-gutter')).toBe(288);
        expect(rule(source, '.column')).toMatch(/margin-inline-start:\s*var\(--layout-sidebar-size\);/);
        expect(rule(source, '.main')).toMatch(/padding-inline:\s*var\(--space-page\);/);
        // never centred away from its start, at any window width
        expect(rule(source, '.content')).toMatch(/margin-inline-start:\s*0;\s*margin-inline-end:\s*auto;/);
      });

      it('makes the open sidebar 256 wide, from the window\'s top to its bottom, on the surface colour with one end border', async () => {
        const panel = rule(await css(), '.sidebar');
        expect(panel).toMatch(/inset-block:\s*0;/);
        expect(panel).toMatch(/inset-inline-start:\s*0;/);
        expect(panel).toMatch(/inline-size:\s*calc\(var\(--space-16\) \* 4\);/);
        expect(panel).toMatch(/border-inline-end:\s*var\(--size-border\) solid var\(--color-border\);/);
        expect(panel).toMatch(/background-color:\s*var\(--color-bg-canvas\);/);
      });

      it('has a scroller that never scrolls sideways, and only up and down when the items do not fit the height (the kit\'s ScrollArea)', async () => {
        const scroll = rule(await css(), '.scroll');
        expect(scroll).toMatch(/min-block-size:\s*0;/);
        expect(scroll).toMatch(/min-inline-size:\s*0;/);
        const area = await scrollAreaCss();
        expect(area).toMatch(/overflow:\s*hidden auto;/);
        expect(area).toMatch(/scrollbar-width:\s*none;/);
        expect(area).toMatch(/\.view::-webkit-scrollbar\s*{\s*display:\s*none;/);
      });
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

    it('lets the content and the top bar use the window\'s width, between the gutters (ui-standards 3.5a)', async () => {
      const source = await css();
      expect(rule(source, '.content')).toMatch(/max-inline-size:\s*none;/);
      expect(rule(source, '.bar')).toMatch(/max-inline-size:\s*none;/);
      expect(source).not.toMatch(/--layout-content-max/);
      expect(rule(source, '.main')).toMatch(/padding-inline:\s*var\(--space-page\);/);
    });

    describe("the content column's insets", () => {
      it('is as wide as the sidebar is, set in CSS from its state and only from 1024 px: 256 open, 68 as a pill (12 in from the edge and 56 wide)', async () => {
        const source = await css();
        expect(rule(source, '.root')).toMatch(/--layout-sidebar-size:\s*0px;/);
        expect(source).toMatch(/@media \(width >= 1024px\)\s*{\s*\.root:is\(\[data-variant="signed-in"\], \[data-variant="pending"\]\)\s*{\s*--layout-sidebar-size:\s*calc\(var\(--space-16\) \* 4\);\s*}/);
        expect(source).toMatch(/\[data-nav="collapsed"\]\s*{\s*--layout-sidebar-size:\s*calc\(var\(--space-3\) \+ var\(--pill-size\)\);/);
      });

      it('keeps the column clear of the fixed sidebar, which takes exactly that width', async () => {
        const source = await css();
        expect(rule(source, '.column')).toMatch(/margin-inline-start:\s*var\(--layout-sidebar-size\);/);
        const sidebar = rule(source, '.sidebar');
        expect(sidebar).toMatch(/position:\s*fixed;/);
        expect(sidebar).toMatch(/inline-size:\s*calc\(var\(--space-16\) \* 4\);/);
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

  describe('the open sidebar fits without scrolling from 800 high (ui-standards 3.7b)', () => {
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
