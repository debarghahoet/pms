// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { RouterProvider } from 'react-aria-components';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShellContext, type ShellState } from '../AppShell/shell.ts';
import { NAV_MENU, RoleNav, type RoleNavGroup } from './RoleNav.tsx';
import { SidebarItem } from './SidebarItem.tsx';

afterEach(cleanup);

/** The module's source, read from disk: Vitest turns a CSS import into an empty module. */
async function css(): Promise<string> {
  const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  const source = await fs.readFile(`${root}${decodeURIComponent(new URL('./RoleNav.module.css', import.meta.url).pathname)}`, 'utf8');
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}

const GROUPS: RoleNavGroup[] = [
  {
    id: 'work',
    label: 'Work',
    items: [
      { id: 'tasks', label: 'Tasks', href: '/tasks', icon: 'tasks' },
      { id: 'me', label: 'Me', href: '/me', icon: 'users' },
    ],
  },
  { id: 'more', label: 'More', items: [{ id: 'team', label: 'Team', href: '/team?view=all', icon: 'building' }] },
];

const current = () => screen.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('aria-current')]);
const inShell = (state: Partial<ShellState>, ...children: Parameters<typeof h>[2][]) =>
  h(ShellContext, { value: { collapsed: false, panel: false, close: () => {}, ...state } }, ...children);

describe('RoleNav (CMP-65)', () => {
  it('is one navigation landmark named "Main", with a list per group named by its small heading, in order', () => {
    render(h(RoleNav, { groups: GROUPS }));
    expect(screen.getAllByRole('navigation')).toHaveLength(1);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(nav.dataset['component']).toBe('role-nav');
    const lists = within(nav).getAllByRole('list', { name: /.+/ });
    expect(lists.map((list) => list.getAttribute('aria-label') ?? document.getElementById(list.getAttribute('aria-labelledby') ?? '')?.textContent)).toEqual(['Work', 'More']);
    expect(within(nav).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Tasks', '/tasks'],
      ['Me', '/me'],
      ['Team', '/team?view=all'],
    ]);
  });

  it('draws an icon before every label, hidden from assistive tech, so the label is the link\'s name', () => {
    render(h(RoleNav, { groups: GROUPS }));
    for (const link of screen.getAllByRole('link')) {
      const icon = link.querySelector('[data-component="icon"]');
      expect(icon?.getAttribute('aria-hidden')).toBe('true');
      expect(link.firstElementChild).toBe(icon); // the icon leads
    }
    expect(screen.getByRole('link', { name: 'Tasks' }).querySelector('[data-icon]')?.getAttribute('data-icon')).toBe('tasks');
  });

  it('marks its own page as the current page, and nothing else', () => {
    render(h(RoleNav, { groups: GROUPS, current: { id: 'me', at: 'page' } }));
    expect(current()).toEqual([
      ['Tasks', null],
      ['Me', 'page'],
      ['Team', null],
    ]);
  });

  it('marks the item as current, not as the page, on another page of its section (/me/access under Me)', () => {
    render(h(RoleNav, { groups: GROUPS, current: { id: 'me', at: 'section' } }));
    expect(current()[1]).toEqual(['Me', 'true']);
  });

  it('marks nothing on a page outside every section', () => {
    render(h(RoleNav, { groups: GROUPS }));
    expect(current().every(([, value]) => value === null)).toBe(true);
  });

  it("navigates inside the app through React Aria's RouterProvider, without loading a page", async () => {
    const navigate = vi.fn();
    render(h(RouterProvider, { navigate, children: h(RoleNav, { groups: GROUPS }) }));
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    await act(async () => {
      fireEvent(screen.getByRole('link', { name: 'Team' }), click);
    });
    expect(navigate).toHaveBeenCalledWith('/team?view=all', undefined);
    expect(click.defaultPrevented).toBe(true);
  });

  describe('in the collapsed rail', () => {
    it('keeps every link and its name, and says it is collapsed', () => {
      render(inShell({ collapsed: true }, h(RoleNav, { groups: GROUPS })));
      expect(screen.getByRole('navigation', { name: 'Main' }).dataset['collapsed']).toBe('true');
      expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['Tasks', 'Me', 'Team']);
      expect(screen.getByRole('link', { name: 'Me' })).toBeTruthy();
    });

    it('shows each item\'s name as a tooltip on focus, and none when expanded', async () => {
      const { rerender } = render(h(RoleNav, { groups: GROUPS }));
      await act(async () => {
        screen.getByRole('link', { name: 'Me' }).focus();
      });
      expect(screen.queryByRole('tooltip')).toBeNull();
      rerender(inShell({ collapsed: true }, h(RoleNav, { groups: GROUPS })));
      // a keyboard (focus-visible) opens it at once; React Aria decides by the last input, so press a key first
      await act(async () => {
        fireEvent.keyDown(document.body, { key: 'Tab' });
        screen.getByRole('link', { name: 'Me' }).focus();
      });
      expect(within(await screen.findByRole('tooltip')).getByText('Me')).toBeTruthy();
    });

    it('fades the words by opacity, so they stay in the page for assistive tech and for the width coming back', async () => {
      const source = await css();
      const faded = /\.root\[data-collapsed="true"\] \.label,[^{]*{([^}]*)}/.exec(source)?.[1] ?? '';
      expect(faded).toMatch(/opacity:\s*0;/);
      expect(faded).not.toMatch(/display|visibility|font-size|inline-size/);
    });
  });

  describe('in the narrow screen\'s panel', () => {
    it('focuses the current link when it opens, and the first link on a page outside every section', () => {
      const { unmount } = render(inShell({ panel: true }, h(RoleNav, { groups: GROUPS, current: { id: 'me', at: 'section' } })));
      expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Me' }));
      unmount();
      render(inShell({ panel: true }, h(RoleNav, { groups: GROUPS })));
      expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Tasks' }));
    });

    it('closes the panel when a link is followed, and navigates inside the app', async () => {
      const close = vi.fn();
      const navigate = vi.fn();
      render(h(RouterProvider, { navigate, children: inShell({ panel: true, close }, h(RoleNav, { groups: GROUPS })) }));
      await act(async () => {
        fireEvent.click(screen.getByRole('link', { name: 'Team' }));
      });
      expect(navigate).toHaveBeenCalledWith('/team?view=all', undefined);
      expect(close).toHaveBeenCalledTimes(1);
    });

    it('does nothing of the kind in the fixed sidebar', async () => {
      const close = vi.fn();
      render(inShell({ close }, h(RoleNav, { groups: GROUPS })));
      await act(async () => {
        fireEvent.click(screen.getByRole('link', { name: 'Team' }));
      });
      expect(close).not.toHaveBeenCalled();
      expect(document.activeElement).not.toBe(screen.getByRole('link', { name: 'Tasks' }));
    });
  });

  it('keeps the narrow screen\'s button and panel names for the shell to use', () => {
    expect(NAV_MENU).toEqual({ button: 'Menu', list: 'Main menu' });
  });

  describe('styles (11 §8.2, §11.13)', () => {
    let source = '';
    const rule = (selector: string): string => {
      const escaped = selector.replace(/[.[\]]/g, '\\$&');
      return new RegExp(`${escaped}\\s*{([^}]*)}`).exec(source)?.[1] ?? '';
    };

    it('sets every item in the label style at control height, so the current one needs no reserved width', async () => {
      source = await css();
      expect(source.trim().startsWith('@layer components {')).toBe(true);
      const link = rule('.link');
      expect(link).toMatch(/font-weight:\s*var\(--text-label-weight\)/);
      expect(link).toMatch(/font-size:\s*var\(--text-label\)/);
      expect(link).toMatch(/min-block-size:\s*var\(--size-control-lg\)/);
    });

    it('marks the current item with a tint, ink and an inset accent bar, which take no space', async () => {
      source = await css();
      const marked = rule('.link[aria-current]');
      expect(marked).toMatch(/box-shadow:\s*inset var\(--space-0-5\) 0 0 var\(--color-accent\)/);
      expect(marked).toMatch(/background-color:\s*var\(--color-accent-subtle-bg\)/);
      expect(marked).toMatch(/color:\s*var\(--color-text\)/);
      // nothing that takes space changes with the state (the lint checks the same for every state selector)
      expect(marked).not.toMatch(/(^|[\s;])(border|padding|margin|font-weight|font-size|inline-size|block-size)/);
    });

    it('moves nothing but opacity when the words fade, and nothing at all under reduced motion', async () => {
      source = await css();
      expect(rule('.label')).toMatch(/transition-property:\s*opacity;/);
      expect(source).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*{\s*\.label\s*{\s*transition-property:\s*none;/);
    });
  });
});

describe('SidebarItem', () => {
  it('is a button that looks like an item: an icon and its label, which is its name; it acts and never navigates', async () => {
    const onPress = vi.fn();
    render(h(SidebarItem, { label: 'Take the tour', icon: 'play', onPress }));
    const button = screen.getByRole('button', { name: 'Take the tour' });
    expect(button.querySelector('[data-icon="play"]')).not.toBeNull();
    await act(async () => {
      fireEvent.click(button);
    });
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('carries a tooltip with its label in the collapsed rail, and keeps its name', async () => {
    render(inShell({ collapsed: true }, h(SidebarItem, { label: 'Collapse menu', icon: 'collapse', onPress: () => {}, 'aria-expanded': true })));
    const button = screen.getByRole('button', { name: 'Collapse menu' });
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.dataset['collapsed']).toBe('true');
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'Tab' });
      button.focus();
    });
    expect(within(await screen.findByRole('tooltip')).getByText('Collapse menu')).toBeTruthy();
  });
});
