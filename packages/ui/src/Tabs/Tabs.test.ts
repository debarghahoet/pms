// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { type ReactElement, createElement as h } from 'react';
import { RouterProvider } from 'react-aria-components';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { type TabItem, Tabs, type TabsProps, fitTabs } from './Tabs.tsx';

afterEach(cleanup);

const SECTIONS: TabItem[] = [
  { id: 'objectives', label: 'Objectives', count: 5900000 },
  { id: 'targets', label: 'Targets', count: null },
  { id: 'history', label: 'History' },
];

function sections(extra: Partial<TabsProps> = {}): ReactElement {
  return h(Tabs, { 'aria-label': 'Goal sections', tabs: SECTIONS, children: (key: string) => h('p', null, `The ${key} page`), ...extra });
}

const selected = (): string | null | undefined => screen.getAllByRole('tab').find((t) => t.getAttribute('aria-selected') === 'true')?.textContent;

describe('Tabs', () => {
  it('is a named tab list with the first tab selected and its content in the one panel', () => {
    render(sections());
    expect(screen.getByRole('tablist', { name: 'Goal sections' })).toBeTruthy();
    expect(screen.getAllByRole('tab').map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    const panel = screen.getByRole('tabpanel');
    expect(panel.textContent).toBe('The objectives page');
    expect(screen.getAllByRole('tab')[0]?.getAttribute('aria-controls')).toBe(panel.id);
    expect(panel.closest('[data-component="tabs"]')).not.toBeNull();
  });

  it('shows a count grouped for en-IN, reserves the badge while a count loads, and has none where none is given', () => {
    render(sections());
    const [objectives, targets, history] = screen.getAllByRole('tab');
    expect(objectives?.textContent).toBe('Objectives59,00,000');
    expect(targets?.querySelector('[data-pending]')?.textContent).toBe(''); // the box is there, empty
    expect(targets?.children).toHaveLength(2);
    expect(history?.children).toHaveLength(1);
  });

  it('selects on a press when uncontrolled, and reports it', () => {
    const onSelectionChange = vi.fn();
    render(sections({ defaultSelectedKey: 'targets', onSelectionChange }));
    expect(selected()).toBe('Targets');
    act(() => fireEvent.click(screen.getByRole('tab', { name: 'History' })));
    expect(onSelectionChange).toHaveBeenCalledWith('history');
    expect(selected()).toBe('History');
    expect(screen.getByRole('tabpanel').textContent).toBe('The history page');
  });

  it('moves with the arrow keys, selecting as focus moves', () => {
    render(sections());
    const first = screen.getAllByRole('tab')[0]!;
    act(() => first.focus());
    act(() => fireEvent.keyDown(first, { key: 'ArrowRight' }));
    expect(document.activeElement?.textContent).toBe('Targets');
    expect(selected()).toBe('Targets');
  });

  it('stays on the caller\'s tab when controlled, until the caller changes it', () => {
    const onSelectionChange = vi.fn();
    const view = render(sections({ selectedKey: 'objectives', onSelectionChange }));
    act(() => fireEvent.click(screen.getByRole('tab', { name: 'History' })));
    expect(onSelectionChange).toHaveBeenCalledWith('history');
    expect(selected()).toBe('Objectives59,00,000');
    view.rerender(sections({ selectedKey: 'history', onSelectionChange }));
    expect(selected()).toBe('History');
  });

  it('selects the first tab for an id that is no tab\'s, without reporting a change, and still shows its panel', () => {
    const onSelectionChange = vi.fn();
    render(sections({ selectedKey: 'elsewhere', onSelectionChange }));
    expect(selected()).toBe('Objectives59,00,000');
    expect(screen.getByRole('tabpanel').textContent).toBe('The objectives page');
    expect(onSelectionChange).not.toHaveBeenCalled();
  });

  describe('as link tabs, for routed sub-pages', () => {
    const PAGES: TabItem[] = [
      { id: '/people', label: 'People', href: '/people' },
      { id: '/people/invitations', label: 'Invitations', href: '/people/invitations', count: 3 },
    ];
    const pages = (selectedKey: string, navigate: (href: string) => void): ReactElement =>
      h(RouterProvider, { navigate, children: h(Tabs, { 'aria-label': 'People admin', tabs: PAGES, selectedKey, children: h('p', null, `Outlet for ${selectedKey}`) }) });

    it('draws each tab as a link to its page, with the route\'s tab selected', () => {
      render(pages('/people/invitations', vi.fn()));
      const tabs = screen.getAllByRole('tab');
      expect(tabs.map((t) => [t.tagName, t.getAttribute('href')])).toEqual([['A', '/people'], ['A', '/people/invitations']]);
      expect(selected()).toBe('Invitations3');
      expect(screen.getByRole('tabpanel').textContent).toBe('Outlet for /people/invitations');
    });

    it('navigates through the app\'s router on a press', () => {
      const navigate = vi.fn();
      render(pages('/people', navigate));
      act(() => fireEvent.click(screen.getByRole('tab', { name: 'Invitations 3' })));
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate.mock.calls[0]?.[0]).toBe('/people/invitations');
    });

    it('does not navigate as the arrows move focus: a link tab is chosen with Enter', () => {
      const navigate = vi.fn();
      render(pages('/people', navigate));
      const first = screen.getAllByRole('tab')[0]!;
      act(() => first.focus());
      act(() => fireEvent.keyDown(first, { key: 'ArrowRight' }));
      expect(document.activeElement?.textContent).toBe('Invitations3');
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  it('is the segmented look: a track of pills that never scrolls, and selecting changes colour and shadow, nothing else', async () => {
    const css = await moduleCss(new URL('./Tabs.module.css', import.meta.url));
    expect(css).not.toMatch(/overflow:\s*(auto|scroll)/);
    expect(css).not.toMatch(/border-block-end/); // no underline (the owner's rule, 10 Dec)
    // the track: SegmentedControl's, a grey fill with the nest inset, its radius concentric with the pills
    expect(declarations(css, '.list').join()).toMatch(/background-color:\s*var\(--color-bg-track\)/);
    expect(declarations(css, '.list').join()).toMatch(/padding:\s*var\(--nest-inset\)/);
    expect(declarations(css, '.tab').join()).toMatch(/border-radius:\s*max\(var\(--radius-2\), calc\(var\(--nest-r\) - var\(--nest-inset\)\)\)/);
    expect(declarations(css, '.tab').join()).toMatch(/flex:\s*none/);
    expect(declarations(css, '.tab').join()).toMatch(/min-block-size:\s*var\(--size-control-sm\)/);
    // the selected state sets the ink only; the white pill is the track's ::before, which glides (useSelectionMark.ts) and moves nothing
    const properties = declarations(css, '.tab[data-selected]').join(';').split(';').map((d) => d.split(':')[0]?.trim()).filter(Boolean);
    expect(properties).toEqual(['color']);
    expect(declarations(css, '.list::before').join()).toMatch(/background-color:\s*var\(--color-bg-canvas\)/);
    expect(declarations(css, '.list::before').join()).toMatch(/box-shadow:\s*var\(--shadow-raised\)/);
    expect(declarations(css, '.list::before').join()).toMatch(/transform:\s*translateX\(var\(--mark-x/);
    // the ring sits outside the pill and inside the track's inset (2 + 2 = 4), so the track's clip never cuts it
    expect(declarations(css, '.tab[data-focus-visible]').join()).toMatch(/outline-offset:\s*var\(--size-focus-ring-offset\)/);
    expect(declarations(css, '.count').join()).toMatch(/min-inline-size:\s*calc\(2ch/);
    // the measuring copy takes no room, and is spaced as the track is
    expect(declarations(css, '.measure').join()).toMatch(/inline-size:\s*0/);
    expect(declarations(css, '.measure').join()).toMatch(/padding:\s*var\(--nest-inset\)/);
    // at scale: a bar never grows past its column, whatever a tab is called
    expect(declarations(css, '.list').join()).toMatch(/max-inline-size:\s*100%/);
    expect(declarations(css, '.list').join()).toMatch(/overflow:\s*hidden/);
  });

  it('marks the tab list, not the page under it, for a guided tour', () => {
    render(sections({ tour: 'goals.views' }));
    const marked = document.querySelector('[data-tour="goals.views"]');
    expect(marked?.getAttribute('role')).toBe('tablist');
  });

  describe('when the tabs do not fit', () => {
    it('keeps every tab where they all fit, or where the width is not known yet', () => {
      expect(fitTabs([100, 100, 100], 400, 80, 0)).toEqual([true, true, true]);
      expect(fitTabs([100, 100, 100], 0, 80, 0)).toEqual([true, true, true]);
      expect(fitTabs([], 300, 80, -1)).toEqual([]);
    });

    it('keeps as many from the start as fit beside "More", and sends the rest to the menu', () => {
      expect(fitTabs([100, 100, 100, 100], 300, 80, 0)).toEqual([true, true, false, false]);
      expect(fitTabs([100, 100, 100, 100], 380, 80, 0)).toEqual([true, true, true, false]);
    });

    it('always keeps the selected tab in the bar, in its own place', () => {
      expect(fitTabs([100, 100, 100, 100], 300, 80, 3)).toEqual([true, false, false, true]);
      expect(fitTabs([100, 100, 100, 100], 380, 80, 2)).toEqual([true, true, true, false]);
    });

    it('stops at the first tab that does not fit, so the bar is never a shuffled subset', () => {
      expect(fitTabs([100, 300, 50, 50], 300, 50, 0)).toEqual([true, false, false, false]);
    });

    it('keeps the selected tab even when it alone is wider than the room (a 60-character name), and drops the rest', () => {
      expect(fitTabs([480, 100, 100], 300, 80, 0)).toEqual([true, false, false]);
      expect(fitTabs([100, 100, 100, 100, 100, 100, 100], 250, 80, 6)).toEqual([false, false, false, false, false, false, true]);
    });

    it('lists the dropped tabs in a "More" menu, in order, and choosing one selects it', async () => {
      const original = globalThis.ResizeObserver;
      const rect = Element.prototype.getBoundingClientRect;
      // a 7-tab bar 300 wide, each tab 100 wide (the "More" button too)
      Element.prototype.getBoundingClientRect = function (this: Element): DOMRect {
        const own = this as HTMLElement;
        const w = own.dataset['component'] === undefined && own.parentElement?.getAttribute('aria-hidden') === 'true' ? 100 : own.getAttribute('data-component') === 'tabs' ? 0 : own.className.includes('bar') ? 300 : 0;
        return { width: w, height: 0, top: 0, left: 0, right: w, bottom: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
      };
      try {
        const names = ['Mine', 'Drafts', 'Team', 'Department', 'Company', 'Alignment', 'Archive'];
        const onSelectionChange = vi.fn();
        render(h(Tabs, { 'aria-label': 'Goal sections', tabs: names.map((n) => ({ id: n.toLowerCase(), label: n })), onSelectionChange, children: h('p', null, 'x') }));
        expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Mine', 'Drafts']);
        const more = screen.getByRole('button', { name: 'More' });
        act(() => fireEvent.click(more));
        const menu = await screen.findByRole('menu');
        expect(within(menu).getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Team', 'Department', 'Company', 'Alignment', 'Archive']);
        act(() => fireEvent.click(within(menu).getByRole('menuitem', { name: 'Company' })));
        expect(onSelectionChange).toHaveBeenCalledWith('company');
      } finally {
        Element.prototype.getBoundingClientRect = rect;
        globalThis.ResizeObserver = original;
      }
    });
  });
});
