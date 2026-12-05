// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { RouterProvider } from 'react-aria-components';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RoleNav, type RoleNavItem } from './RoleNav.tsx';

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
