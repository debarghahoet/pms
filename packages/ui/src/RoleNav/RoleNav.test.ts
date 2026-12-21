// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { RouterProvider } from 'react-aria-components';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShellContext, type ShellState } from '../AppShell/shell.ts';
import { NavBellItem } from './NavBellItem.tsx';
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
  h(ShellContext, { value: { collapsed: false, panel: false, exiting: false, close: () => {}, ...state } }, ...children);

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
    const railLinks = () => screen.getAllByRole('link');

    it('keeps every link and its name (the aria-label), and says it is collapsed', () => {
      render(inShell({ collapsed: true }, h(RoleNav, { groups: GROUPS })));
      expect(screen.getByRole('navigation', { name: 'Main' }).dataset['collapsed']).toBe('true');
      expect(railLinks().map((a) => a.getAttribute('aria-label'))).toEqual(['Tasks', 'Me', 'Team']);
      expect(screen.getByRole('link', { name: 'Me' })).toBeTruthy();
      expect(railLinks().map((a) => a.getAttribute('href'))).toEqual(['/tasks', '/me', '/team?view=all']);
    });

    it('draws each item as its icon alone: no label in the box, so nothing is as wide as its words', () => {
      render(inShell({ collapsed: true }, h(RoleNav, { groups: GROUPS })));
      for (const link of railLinks()) {
        expect(link.dataset['collapsed']).toBe('true');
        expect(link.textContent).toBe('');
        expect([...link.children].map((child) => child.getAttribute('data-component'))).toEqual(['icon']);
      }
    });

    it('keeps each group\'s heading in the page, visually hidden, as the list\'s name; the hairline is drawn instead', () => {
      render(inShell({ collapsed: true }, h(RoleNav, { groups: GROUPS })));
      const nav = screen.getByRole('navigation', { name: 'Main' });
      expect(within(nav).getAllByRole('list', { name: /.+/ }).map((list) => document.getElementById(list.getAttribute('aria-labelledby') ?? '')?.textContent)).toEqual(['Work', 'More']);
      expect(nav.querySelector('[class*="headingText"]')).toBeNull(); // the visible words are not rendered
    });

    it('shows every item\'s name as a tooltip on focus, beside it (placement end), and none when expanded', async () => {
      const { rerender } = render(h(RoleNav, { groups: GROUPS }));
      await act(async () => {
        screen.getByRole('link', { name: 'Me' }).focus();
      });
      expect(screen.queryByRole('tooltip')).toBeNull();
      rerender(inShell({ collapsed: true }, h(RoleNav, { groups: GROUPS })));
      // a keyboard (focus-visible) opens it at once; React Aria decides by the last input, so press a key first
      for (const name of ['Tasks', 'Me', 'Team']) {
        await act(async () => {
          fireEvent.keyDown(document.body, { key: 'Tab' });
          screen.getByRole('link', { name }).focus();
        });
        const tip = await screen.findByRole('tooltip');
        expect(within(tip).getByText(name)).toBeTruthy();
        expect(tip.dataset['placement']).toBe('right'); // `end` in a left-to-right page
        await act(async () => {
          screen.getByRole('link', { name }).blur();
        });
      }
    });

    it('sets every item as a 40 round button, the icon centred, and the current item\'s highlight is that circle', async () => {
      const source = await css();
      const square = /\.link\[data-collapsed="true"\]\s*{([^}]*)}/.exec(source)?.[1] ?? '';
      expect(square).toMatch(/inline-size:\s*var\(--size-control-lg\);/);
      expect(square).toMatch(/min-block-size:\s*var\(--size-control-lg\);/);
      expect(square).toMatch(/border-radius:\s*max\(var\(--radius-2\), calc\(var\(--nest-r\) - var\(--nest-inset\)\)\);/);
      expect(square).toMatch(/padding-inline:\s*0;/);
      expect(square).toMatch(/justify-content:\s*center;/);
      expect(square).toMatch(/margin-inline:\s*auto;/);
      // the tint and the bar are the link's own background and shadow, so in the rail they fill the square
      expect(/\.link\[aria-current\]\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/background-color:\s*var\(--color-accent-subtle-bg\)/);
    });

    it('lets no column grow to its widest content', async () => {
      const source = await css();
      for (const selector of ['.groups', '.group', '.items']) {
        expect(new RegExp(`${selector.replace('.', '\\.')}\\s*{([^}]*)}`).exec(source)?.[1]).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\);/);
      }
    });
  });

  describe('expanded', () => {
    it('is unchanged: a row of an icon and its label, named by its content, with no tooltip and no aria-label', async () => {
      render(h(RoleNav, { groups: GROUPS }));
      const links = screen.getAllByRole('link');
      expect(links.map((a) => a.textContent)).toEqual(['Tasks', 'Me', 'Team']);
      for (const link of links) {
        expect(link.dataset['collapsed']).toBe('false');
        expect(link.hasAttribute('aria-label')).toBe(false);
        expect([...link.children].map((child) => child.tagName.toLowerCase())).toEqual(['svg', 'span']);
      }
      expect(screen.getByRole('navigation', { name: 'Main' }).dataset['collapsed']).toBe('false');
      expect(Array.from(document.querySelectorAll('p')).map((p) => p.textContent)).toEqual(['Work', 'More']);
      expect(/\.link\s*{([^}]*)}/.exec(await css())?.[1]).toMatch(/inline-size:\s*100%;/);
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

    it('marks the current item with a tint, accent ink and a 3 px accent bar at its edge, which take no space', async () => {
      source = await css();
      const marked = rule('.link[aria-current]');
      expect(rule('.link[aria-current]::before')).toMatch(/background-color:\s*var\(--color-accent\)/);
      expect(rule('.link::before')).toMatch(/inline-size:\s*var\(--size-accent-bar\)/); // always there: the current item changes only its colour
      expect(marked).toMatch(/background-color:\s*var\(--color-accent-subtle-bg\)/);
      expect(marked).toMatch(/color:\s*var\(--color-text-link\)/);
      // nothing that takes space changes with the state (the lint checks the same for every state selector)
      expect(marked).not.toMatch(/(^|[\s;])(border|padding|margin|font-weight|font-size|inline-size|block-size)/);
    });

    it('has no motion of its own: the sidebar slides and fades as a whole (AppShell), and nothing in the items moves', async () => {
      source = await css();
      expect(source).not.toMatch(/transition|animation|(^|[^-])transform\s*:|keyframes/);
    });
  });

  describe('the open sidebar and the closed pill share one set of links', () => {
    it('shows the words and draws no tooltip while open, and only the icons (named by aria-label) in the pill', async () => {
      const { rerender } = render(inShell({ collapsed: true }, h(RoleNav, { groups: GROUPS })));
      expect(screen.getAllByRole('link').every((a) => a.textContent === '' && a.hasAttribute('aria-label') && a.dataset['collapsed'] === 'true')).toBe(true);
      rerender(inShell({ collapsed: false }, h(RoleNav, { groups: GROUPS })));
      const after = screen.getAllByRole('link');
      expect(after.map((a) => a.textContent)).toEqual(['Tasks', 'Me', 'Team']);
      expect(after.every((a) => !a.hasAttribute('aria-label') && a.dataset['collapsed'] === 'false')).toBe(true);
      await act(async () => {
        fireEvent.keyDown(document.body, { key: 'Tab' });
        after[1]?.focus();
      });
      expect(screen.queryByRole('tooltip')).toBeNull();
    });

    it('does not close anything when a link is followed in the fixed sidebar: it stays as the person left it', async () => {
      const close = vi.fn();
      render(inShell({ collapsed: false, close }, h(RoleNav, { groups: GROUPS })));
      await act(async () => {
        fireEvent.click(screen.getByRole('link', { name: 'Me' }));
      });
      expect(close).not.toHaveBeenCalled();
    });

    it('carries the tour landmark on the copy that stays, and none on the copy leaving while the sidebar opens or closes', () => {
      const withAdmin: RoleNavGroup[] = [{ id: 'org', label: 'Organisation', items: [{ id: 'admin', label: 'Admin', icon: 'settings', tour: 'shell.admin', items: [{ id: 'people', label: 'People', href: '/people', icon: 'users' }] }] }];
      const { unmount } = render(inShell({ collapsed: true }, h(RoleNav, { groups: withAdmin })));
      expect(document.querySelector('[data-tour="shell.admin"]')).not.toBeNull();
      unmount();
      render(inShell({ collapsed: true, exiting: true }, h(RoleNav, { groups: withAdmin })));
      expect(document.querySelector('[data-tour="shell.admin"]')).toBeNull();
    });
  });

  describe('a menu item (Admin)', () => {
    const ADMIN: RoleNavGroup[] = [
      ...GROUPS,
      {
        id: 'org',
        label: 'Organisation',
        items: [
          {
            id: 'admin',
            label: 'Admin',
            icon: 'settings',
            tour: 'shell.admin',
            items: [
              { id: 'people', label: 'People', href: '/people', icon: 'users' },
              { id: 'departments', label: 'Departments', href: '/people?view=departments', icon: 'building' },
            ],
          },
        ],
      },
    ];
    const adminButton = () => screen.getByRole('button', { name: 'Admin' });

    it('is one button in the list where the words show, closed until pressed: its links are not in the page, nor in the tab order', () => {
      render(h(RoleNav, { groups: ADMIN }));
      expect(adminButton().getAttribute('aria-expanded')).toBe('false');
      expect(adminButton().getAttribute('data-tour')).toBe('shell.admin');
      expect(screen.queryByRole('link', { name: 'People' })).toBeNull();
      expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['Tasks', 'Me', 'Team']);
    });

    it('opens as an expandable group of its links, with every href kept, and closes again', async () => {
      render(h(RoleNav, { groups: ADMIN }));
      await act(async () => {
        fireEvent.click(adminButton());
      });
      expect(adminButton().getAttribute('aria-expanded')).toBe('true');
      const list = screen.getByRole('list', { name: 'Admin' });
      expect(within(list).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
        ['People', '/people'],
        ['Departments', '/people?view=departments'],
      ]);
      await act(async () => {
        fireEvent.click(adminButton());
      });
      expect(screen.queryByRole('link', { name: 'People' })).toBeNull();
    });

    it('is open, and drawn as holding the current page, when the current page is one of its links', () => {
      render(h(RoleNav, { groups: ADMIN, current: { id: 'departments', at: 'page' } }));
      expect(adminButton().getAttribute('aria-expanded')).toBe('true');
      expect(adminButton().getAttribute('data-holds-current')).toBe('true');
      expect(screen.getByRole('link', { name: 'Departments' }).getAttribute('aria-current')).toBe('page');
      expect(screen.getByRole('link', { name: 'People' }).hasAttribute('aria-current')).toBe(false);
    });

    it('is a flyout from its icon in the rail: a button named Admin with a tooltip, and a menu of the links beside it', async () => {
      render(inShell({ collapsed: true }, h(RoleNav, { groups: ADMIN })));
      const button = adminButton();
      expect(button.textContent).toBe('');
      expect(button.hasAttribute('aria-haspopup')).toBe(true);
      await act(async () => {
        fireEvent.click(button);
      });
      const menu = await screen.findByRole('menu', { name: 'Admin' });
      expect(within(menu).getAllByRole('menuitem').map((item) => [item.textContent, item.getAttribute('href')])).toEqual([
        ['People', '/people'],
        ['Departments', '/people?view=departments'],
      ]);
    });

    it('marks the page the flyout holds as current inside the menu', async () => {
      render(inShell({ collapsed: true }, h(RoleNav, { groups: ADMIN, current: { id: 'people', at: 'section' } })));
      await act(async () => {
        fireEvent.click(adminButton());
      });
      const menu = await screen.findByRole('menu', { name: 'Admin' });
      expect(within(menu).getByRole('menuitem', { name: 'People' }).getAttribute('aria-current')).toBe('page');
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

  it('is its label and icon, with no aria-label, when expanded', () => {
    render(h(SidebarItem, { label: 'Take the tour', icon: 'play', onPress: () => {} }));
    const button = screen.getByRole('button', { name: 'Take the tour' });
    expect(button.hasAttribute('aria-label')).toBe(false);
    expect(button.textContent).toBe('Take the tour');
    expect(button.dataset['collapsed']).toBe('false');
  });

  it('carries a tooltip with its label in the collapsed rail, and keeps its name', async () => {
    render(inShell({ collapsed: true }, h(SidebarItem, { label: 'Collapse menu', icon: 'collapse', onPress: () => {}, 'aria-expanded': true })));
    const button = screen.getByRole('button', { name: 'Collapse menu' });
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.dataset['collapsed']).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('Collapse menu');
    expect(button.textContent).toBe(''); // the icon alone, in its square
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'Tab' });
      button.focus();
    });
    expect(within(await screen.findByRole('tooltip')).getByText('Collapse menu')).toBeTruthy();
  });
});

describe('the notifications item (ui-standards 3.9): a custom item that opens the popover', () => {
  const bellItem = (unread: boolean, view: { rail: boolean; panel: boolean; current: 'page' | 'true' | undefined }) =>
    h(NavBellItem, {
      label: 'Notifications',
      name: unread ? 'Notifications, 3 unread' : 'Notifications',
      unread,
      panelLabel: 'Notifications',
      current: view.current,
      children: (close: () => void) => h('button', { type: 'button', onClick: close }, 'Close it'),
    });
  const groups: RoleNavGroup[] = [{ id: 'work', label: 'Work', items: [...GROUPS[0]!.items, { id: 'notifications', label: 'Notifications', href: '/notifications', icon: 'bell' }] }];
  const nav = (props: { panel?: boolean; current?: { id: string; at: 'page' | 'section' } } = {}) =>
    h(RoleNav, { groups, ...(props.current ? { current: props.current } : {}), renderItem: (item, view) => (item.id === 'notifications' && !view.panel ? bellItem(true, view) : null) });

  it('stands in the list as a button with the count in its name and the label drawn, where the other items are links', () => {
    render(inShell({}, nav()));
    const item = screen.getByRole('button', { name: 'Notifications, 3 unread' });
    expect(item.textContent).toBe('Notifications');
    expect(item.getAttribute('aria-haspopup')).toBe('dialog');
    expect(item.querySelector('[data-component="bell-dot"]')).not.toBeNull();
    expect(screen.queryByRole('link', { name: 'Notifications' })).toBeNull();
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['Tasks', 'Me']);
  });

  it('is the 40 round icon button in the pill, named and with a tooltip, and the same box as the links', async () => {
    render(inShell({ collapsed: true }, nav()));
    const item = screen.getByRole('button', { name: 'Notifications, 3 unread' });
    expect(item.dataset['collapsed']).toBe('true');
    expect(item.textContent).toBe('');
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'Tab' });
      item.focus();
    });
    expect(within(await screen.findByRole('tooltip')).getByText('Notifications')).toBeTruthy();
  });

  it('stays an ordinary link in the narrow screen\'s panel (the renderer answers null there)', () => {
    render(inShell({ panel: true }, nav()));
    expect(screen.getByRole('link', { name: 'Notifications' }).getAttribute('href')).toBe('/notifications');
    expect(screen.queryByRole('button', { name: /Notifications/ })).toBeNull();
  });

  it('is marked as the current page when the Notifications page is open', () => {
    render(inShell({}, nav({ current: { id: 'notifications', at: 'page' } })));
    expect(screen.getByRole('button', { name: 'Notifications, 3 unread' }).getAttribute('aria-current')).toBe('page');
  });

  it('opens the popover on a press beside the item, and its content can close it; focus returns to the item', async () => {
    render(inShell({}, nav()));
    const item = screen.getByRole('button', { name: 'Notifications, 3 unread' });
    act(() => item.focus());
    fireEvent.keyDown(item, { key: 'Enter' });
    fireEvent.keyUp(item, { key: 'Enter' });
    const dialog = await screen.findByRole('dialog', { name: 'Notifications' });
    expect(dialog.dataset['placement']).toBe('sidebar');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close it' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(item));
  });

  it('rings its dot in the surface each state of the item draws (hover, pressed, current), which only change a custom property', async () => {
    const source = await css();
    for (const state of ['\\[data-hovered\\]', '\\[data-pressed\\]', '\\[aria-current\\]']) {
      expect(source).toMatch(new RegExp(`\\.link${state}\\s*{[^}]*--bell-ring:`));
    }
  });
});
