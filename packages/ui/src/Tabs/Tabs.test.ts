// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { type ReactElement, createElement as h } from 'react';
import { RouterProvider } from 'react-aria-components';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { type TabItem, Tabs, type TabsProps } from './Tabs.tsx';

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

  it('scrolls inside its own list and marks selection without changing a tab\'s box', async () => {
    const css = await moduleCss(new URL('./Tabs.module.css', import.meta.url));
    expect(declarations(css, '.list').join()).toMatch(/overflow:\s*auto hidden/);
    expect(declarations(css, '.tab').join()).toMatch(/flex:\s*none/);
    // the selected state sets a shadow and a colour only: no geometry, so selecting moves nothing
    const properties = declarations(css, '.tab[data-selected]').join(';').split(';').map((d) => d.split(':')[0]?.trim()).filter(Boolean);
    expect(properties).toEqual(['box-shadow', 'color']);
    expect(declarations(css, '.count').join()).toMatch(/min-inline-size:\s*calc\(2ch/);
  });

  it('marks the tab list, not the page under it, for a guided tour', () => {
    render(sections({ tour: 'goals.views' }));
    const marked = document.querySelector('[data-tour="goals.views"]');
    expect(marked?.getAttribute('role')).toBe('tablist');
  });
});
