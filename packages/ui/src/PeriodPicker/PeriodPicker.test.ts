// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { type ReactElement, createElement as h } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { type PeriodOption, PeriodPicker, type PeriodPickerProps } from './PeriodPicker.tsx';

afterEach(cleanup);

/** `n` quarters, oldest first, ending at Q4 of `lastYear`. */
export function quarters(n: number, lastYear = 2026): PeriodOption[] {
  return Array.from({ length: n }, (_, i) => {
    const from = n - 1 - i; // quarters back from the last
    const year = lastYear - Math.floor(from / 4);
    const q = 4 - (from % 4);
    return { key: `${year}-Q${q}`, label: `Q${q} ${year}`, year };
  });
}

function picker(extra: Partial<PeriodPickerProps> = {}): ReactElement {
  return h(PeriodPicker, { 'aria-label': 'Quarter', periods: quarters(6), value: '2026-Q3', onChange: () => undefined, current: '2026-Q4', ...extra });
}

const trigger = (): HTMLElement => screen.getByRole('button', { name: /^Quarter: / });
const open = async (): Promise<HTMLElement> => {
  act(() => fireEvent.click(trigger()));
  return screen.findByRole('menu');
};

describe('PeriodPicker', () => {
  it('is a named group of previous, the chosen period and next', () => {
    render(picker());
    const group = screen.getByRole('group', { name: 'Quarter' });
    expect(within(group).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Previous period', 'Quarter: Q3 2026', 'Next period']);
    expect(trigger().textContent).toBe('Q3 2026');
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('goes to the period before and after, in the series\' order', () => {
    const onChange = vi.fn();
    render(picker({ onChange }));
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Previous period' })));
    expect(onChange).toHaveBeenLastCalledWith('2026-Q2');
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Next period' })));
    expect(onChange).toHaveBeenLastCalledWith('2026-Q4');
  });

  it('disables the arrow at either end, with its reason, and the press does nothing', () => {
    const onChange = vi.fn();
    const view = render(picker({ onChange, value: '2025-Q3' }));
    const first = screen.getByRole('button', { name: 'Previous period' });
    expect(first.getAttribute('aria-disabled')).toBe('true');
    expect((first.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent)).toContain('This is the earliest period');
    act(() => fireEvent.click(first));
    expect(onChange).not.toHaveBeenCalled();
    view.rerender(picker({ onChange, value: '2026-Q4' }));
    expect(screen.getByRole('button', { name: 'Next period' }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('button', { name: 'Previous period' }).getAttribute('aria-disabled')).toBeNull();
  });

  it('opens a menu grouped by year, newest first, with the chosen period checked and a Current shortcut on top', async () => {
    render(picker());
    const menu = await open();
    expect(menu.closest('[data-component="popover"]')).not.toBeNull();
    const groups = within(menu).getAllByRole('group');
    expect(groups.map((g) => g.getAttribute('aria-labelledby') && document.getElementById(g.getAttribute('aria-labelledby')!)?.textContent)).toEqual(['2026', '2025']);
    const items = within(menu).getAllByRole('menuitemradio');
    expect(items.map((i) => i.textContent)).toEqual(['Current (Q4 2026)', 'Q4 2026', 'Q3 2026', 'Q2 2026', 'Q1 2026', 'Q4 2025', 'Q3 2025']);
    expect(items.filter((i) => i.getAttribute('aria-checked') === 'true').map((i) => i.textContent)).toEqual(['Q3 2026']);
  });

  it('chooses a period from the menu', async () => {
    const onChange = vi.fn();
    render(picker({ onChange }));
    const menu = await open();
    act(() => fireEvent.click(within(menu).getByRole('menuitemradio', { name: 'Q4 2025' })));
    expect(onChange).toHaveBeenLastCalledWith('2025-Q4');
  });

  it('has a Current shortcut that goes to the current period', async () => {
    const onChange = vi.fn();
    render(picker({ onChange }));
    const menu = await open();
    act(() => fireEvent.click(within(menu).getByRole('menuitemradio', { name: 'Current (Q4 2026)' })));
    expect(onChange).toHaveBeenLastCalledWith('2026-Q4');
  });

  it('has a search that narrows the periods by what is typed, and says so when none match', async () => {
    render(picker());
    const menu = await open();
    const search = screen.getByRole('searchbox', { name: 'Search periods' });
    act(() => fireEvent.change(search, { target: { value: '2025' } }));
    expect(within(menu).getAllByRole('menuitemradio').map((i) => i.textContent)).toEqual(['Q4 2025', 'Q3 2025']);
    act(() => fireEvent.change(search, { target: { value: 'zzz' } }));
    expect(within(menu).queryAllByRole('menuitemradio')).toHaveLength(0);
    expect(screen.getByText('No matches')).toBeTruthy();
  });

  it('shows the caller\'s words for a value that is no period, and "No periods" and no way to move when there are none', () => {
    const view = render(picker({ value: 'custom', valueLabel: 'Custom range' }));
    expect(trigger().textContent).toBe('Custom range');
    expect(screen.getByRole('button', { name: 'Next period' }).getAttribute('aria-disabled')).toBe('true');
    view.unmount();
    render(picker({ periods: [], value: '', current: undefined }));
    expect(trigger().textContent).toBe('No periods');
    expect(screen.getByRole('button', { name: 'Previous period' }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('button', { name: 'Next period' }).getAttribute('aria-disabled')).toBe('true');
  });

  it('fits its label between 128 and 192, and never depends on how many periods there are', async () => {
    const css = await moduleCss(new URL('./PeriodPicker.module.css', import.meta.url));
    expect(declarations(css, '.trigger').join()).toMatch(/min-inline-size:\s*calc\(var\(--space-16\) \* 2\)/);
    expect(declarations(css, '.trigger').join()).toMatch(/max-inline-size:\s*calc\(var\(--space-16\) \* 3\)/);
    expect(declarations(css, '.trigger').join()).toMatch(/grid-template-columns:\s*minmax\(0, max-content\)/);
    expect(declarations(css, '.label').join()).toMatch(/overflow:\s*hidden/);
    // the label's box ends before the chevron: no negative margin lets it run underneath (O-19); only a clipped name fades
    expect(declarations(css, '.label').join()).not.toMatch(/margin|padding/);
    expect(css).toMatch(/\.label\[data-clipped\]\s*{[^}]*mask-image/);
    expect(declarations(css, '.scroll').join()).toMatch(/max-block-size:\s*40svh/);
    // the chosen tick is always drawn and toggled by visibility: choosing moves nothing
    expect(declarations(css, '.item[data-selected] .tick').join()).toMatch(/^\s*visibility:\s*visible;?\s*$/);
    expect(css).not.toMatch(/:hover|\[data-hovered\]/);
  });

  describe('at scale', () => {
    it('lists 40 quarters in one menu, grouped into 10 years, in a trigger that is the same width as for one', async () => {
      render(picker({ periods: quarters(40), value: '2026-Q4', current: '2026-Q4' }));
      const menu = await open();
      expect(within(menu).getAllByRole('group')).toHaveLength(10);
      expect(within(menu).getAllByRole('menuitemradio')).toHaveLength(41);
      expect(trigger().textContent).toBe('Q4 2026');
    });

    it('takes a 60-character period name without leaving its box: the full name stays in the button\'s name', () => {
      const long = 'Q4 2026 '.padEnd(60, 'x');
      render(picker({ periods: [{ key: 'a', label: long, year: 2026 }], value: 'a', current: undefined }));
      expect(trigger().getAttribute('aria-label')).toBe(`Quarter: ${long}`);
    });
  });
});
