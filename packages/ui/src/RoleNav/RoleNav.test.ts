// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { RouterProvider } from 'react-aria-components';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NAV_MENU, RoleNav, type RoleNavItem } from './RoleNav.tsx';

afterEach(cleanup);

/** The module's source, read from disk: Vitest turns a CSS import into an empty module. */
async function css(): Promise<string> {
  const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
  const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
  return fs.readFile(`${root}${decodeURIComponent(new URL('./RoleNav.module.css', import.meta.url).pathname)}`, 'utf8');
}

const ITEMS: RoleNavItem[] = [
  { id: 'tasks', label: 'Tasks', href: '/tasks' },
  { id: 'me', label: 'Me', href: '/me' },
  { id: 'team', label: 'Team', href: '/team' },
];

const current = () => screen.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('aria-current')]);

describe('RoleNav (CMP-65)', () => {
  it('is a navigation landmark named "Main", holding a list of the given items in their order', () => {
    render(h(RoleNav, { items: ITEMS }));
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const list = within(nav).getByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(within(list).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Tasks', '/tasks'],
      ['Me', '/me'],
      ['Team', '/team'],
    ]);
    expect(nav.dataset['component']).toBe('role-nav');
  });

  it('marks its own page as the current page, and nothing else', () => {
    render(h(RoleNav, { items: ITEMS, current: { id: 'me', at: 'page' } }));
    expect(current()).toEqual([
      ['Tasks', null],
      ['Me', 'page'],
      ['Team', null],
    ]);
  });

  it("marks the item as current, not as the page, on another page of its section (/me/access under Me)", () => {
    render(h(RoleNav, { items: ITEMS, current: { id: 'me', at: 'section' } }));
    expect(current()[1]).toEqual(['Me', 'true']);
  });

  it('marks nothing on a page outside every section', () => {
    render(h(RoleNav, { items: ITEMS }));
    expect(current().every(([, value]) => value === null)).toBe(true);
  });

  it("navigates inside the app through React Aria's RouterProvider, without loading a page", async () => {
    const navigate = vi.fn();
    render(h(RouterProvider, { navigate, children: h(RoleNav, { items: ITEMS }) }));
    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    await act(async () => {
      fireEvent(screen.getByRole('link', { name: 'Team' }), click);
    });
    expect(navigate).toHaveBeenCalledWith('/team', undefined);
    expect(click.defaultPrevented).toBe(true);
  });

  describe('the narrow variant: one "Menu" button below 1024 px (D95)', () => {
    const button = () => screen.getByRole('button', { name: NAV_MENU.button });
    const open = async () => {
      await act(async () => {
        button().focus(); // as a press does in a browser; the menu gives focus back to where it was
        fireEvent.click(button());
      });
      return screen.findByRole('dialog', { name: NAV_MENU.list });
    };

    it('renders the button closed, with none of its links in the document', () => {
      render(h(RoleNav, { items: ITEMS, current: { id: 'me', at: 'page' } }));
      expect(button().getAttribute('aria-expanded')).toBe('false');
      expect(button().closest('nav')).toBe(screen.getByRole('navigation', { name: 'Main' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getAllByRole('link')).toHaveLength(ITEMS.length);
    });

    it('discloses the same links in the same order, the current one marked and focused', async () => {
      render(h(RoleNav, { items: ITEMS, current: { id: 'me', at: 'section' } }));
      const menu = await open();
      expect(button().getAttribute('aria-expanded')).toBe('true');
      const links = within(within(menu).getByRole('list')).getAllByRole('link');
      expect(links.map((a) => [a.textContent, a.getAttribute('href'), a.getAttribute('aria-current')])).toEqual([
        ['Tasks', '/tasks', null],
        ['Me', '/me', 'true'],
        ['Team', '/team', null],
      ]);
      expect(document.activeElement).toBe(links[1]);
    });

    it('focuses the first link on a page outside every section', async () => {
      render(h(RoleNav, { items: ITEMS }));
      const menu = await open();
      expect(document.activeElement).toBe(within(menu).getAllByRole('link')[0]);
    });

    it('closes on Escape and gives focus back to the button', async () => {
      render(h(RoleNav, { items: ITEMS }));
      const menu = await open();
      await act(async () => {
        fireEvent.keyDown(within(menu).getAllByRole('link')[0] as HTMLElement, { key: 'Escape' });
      });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(button().getAttribute('aria-expanded')).toBe('false');
      await waitFor(() => expect(document.activeElement).toBe(button()));
    });

    it('navigates inside the app from a link, and closes', async () => {
      const navigate = vi.fn();
      render(h(RouterProvider, { navigate, children: h(RoleNav, { items: ITEMS }) }));
      const menu = await open();
      await act(async () => {
        fireEvent.click(within(menu).getByRole('link', { name: 'Team' }));
      });
      expect(navigate).toHaveBeenCalledWith('/team', undefined);
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('shows the row or the button by width alone, and marks the current link without changing its box', async () => {
      const source = (await css()).replace(/\/\*[\s\S]*?\*\//g, '');
      expect(source).toMatch(/\.narrow\s*{\s*display:\s*none;\s*}/);
      expect(source).toMatch(/@media \(width < 1024px\)\s*{\s*\.list\s*{\s*display:\s*none;\s*}\s*\.narrow\s*{\s*display:\s*block;\s*}\s*}/);
      const marked = /\.menuLink\[aria-current\]\s*{([^}]*)}/.exec(source)?.[1] ?? '';
      expect(marked).toMatch(/box-shadow:\s*inset var\(--space-0-5\) 0 0 var\(--color-accent\)/);
      expect(marked).not.toMatch(/(^|[\s;])(border|padding|margin|font-weight|font-size|inline-size|block-size)/);
    });
  });

  describe('styles (11 §8.2, §11.13)', () => {
    let source = '';
    const rule = (selector: string): string => {
      const escaped = selector.replace(/[.[\]]/g, '\\$&');
      return new RegExp(`${escaped}\\s*{([^}]*)}`).exec(source)?.[1] ?? '';
    };

    it('sets every item in the label style at control height, so the current one needs no reserved width', async () => {
      source = (await css()).replace(/\/\*[\s\S]*?\*\//g, '');
      expect(source.trim().startsWith('@layer components {')).toBe(true);
      const link = rule('.link');
      expect(link).toMatch(/font-weight:\s*var\(--text-label-weight\)/);
      expect(link).toMatch(/font-size:\s*var\(--text-label\)/);
      expect(link).toMatch(/min-block-size:\s*var\(--size-control-md\)/);
    });

    it('marks the current item with ink and an inset accent bar, which takes no space', async () => {
      source = (await css()).replace(/\/\*[\s\S]*?\*\//g, '');
      const marked = rule('.link[aria-current]');
      expect(marked).toMatch(/box-shadow:\s*inset 0 calc\(-1 \* var\(--space-0-5\)\) 0 var\(--color-accent\)/);
      expect(marked).toMatch(/color:\s*var\(--color-text\)/);
      // nothing that takes space changes with the state (the lint checks the same for every state selector)
      expect(marked).not.toMatch(/(^|[\s;])(border|padding|margin|font-weight|font-size|inline-size|block-size)/);
    });
  });
});
