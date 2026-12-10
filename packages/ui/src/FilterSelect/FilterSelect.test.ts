// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { moduleCss } from '../testing/moduleCss.ts';
import { FILTER_EDGE, FILTER_SEARCH_MIN, FilterSelect, filterPlacement, type FilterOption } from './FilterSelect.tsx';

afterEach(cleanup);

const options = (count: number, name = (i: number) => `Department ${i + 1}`): FilterOption[] => Array.from({ length: count }, (_, i) => ({ id: `d${i}`, name: name(i) }));
const labels = { search: 'Search departments', noMatches: 'No departments match' };
const select = (count: number, extra: Record<string, unknown> = {}) =>
  render(h(FilterSelect, { label: 'Department', allLabel: 'All', options: options(count), value: undefined, onChange: () => undefined, labels, ...extra }));
const trigger = () => screen.getByRole('button', { name: /^Department:/ });
const open = async () => {
  await act(async () => {
    fireEvent.click(trigger());
  });
  return screen.findByRole('menu');
};

describe('FilterSelect', () => {
  it('reads "Department: All" on its trigger, and the choice once one is made, and that is its name', () => {
    select(3);
    expect(trigger().textContent).toContain('Department: All');
    cleanup();
    select(3, { value: 'd1' });
    expect(trigger().getAttribute('aria-label')).toBe('Department: Department 2');
    cleanup();
    select(3, { value: 'gone' });
    expect(trigger().textContent).toContain('Department: All'); // an id that is no option reads as All
  });

  it('lists "All" first, then the options in the order given, with the current choice ticked', async () => {
    select(3, { value: 'd1' });
    const menu = await open();
    const items = within(menu).getAllByRole('menuitemradio');
    expect(items.map((item) => item.textContent)).toEqual(['All', 'Department 1', 'Department 2', 'Department 3']);
    expect(items.map((item) => item.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true', 'false']);
    expect(items[2]?.querySelector('[data-icon="check"]')).not.toBeNull();
  });

  it('chooses an option, and "All" as undefined, and closes', async () => {
    const onChange = vi.fn();
    select(3, { onChange });
    let menu = await open();
    await act(async () => {
      fireEvent.click(within(menu).getByRole('menuitemradio', { name: 'Department 2' }));
    });
    expect(onChange).toHaveBeenLastCalledWith('d1');
    expect(screen.queryByRole('menu')).toBeNull();
    menu = await open();
    await act(async () => {
      fireEvent.click(within(menu).getByRole('menuitemradio', { name: 'All' }));
    });
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });

  it('has no search for a short list, and a search at the top from nine options', async () => {
    expect(FILTER_SEARCH_MIN).toBe(8);
    select(FILTER_SEARCH_MIN);
    await open();
    expect(screen.queryByRole('searchbox')).toBeNull();
    cleanup();
    select(FILTER_SEARCH_MIN + 1);
    await open();
    const search = screen.getByRole('searchbox', { name: 'Search departments' });
    const menu = screen.getByRole('menu');
    expect(search.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy(); // above the list
  });

  it('can be forced either way with `searchable`', async () => {
    select(3, { searchable: true });
    await open();
    expect(screen.getByRole('searchbox')).toBeTruthy();
    cleanup();
    select(30, { searchable: false });
    await open();
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('narrows the list by what is typed, and says so when nothing matches', async () => {
    select(60);
    await open();
    const search = screen.getByRole('searchbox', { name: 'Search departments' });
    act(() => fireEvent.change(search, { target: { value: 'department 5' } }));
    const names = within(screen.getByRole('menu')).getAllByRole('menuitemradio').map((item) => item.textContent);
    expect(names).toContain('Department 5');
    expect(names).toContain('Department 50');
    expect(names).not.toContain('Department 6');
    act(() => fireEvent.change(search, { target: { value: 'zzz' } }));
    expect(screen.getByText('No departments match')).toBeTruthy();
  });

  it('closes on Escape and gives focus back to the trigger', async () => {
    select(3);
    const menu = await open();
    await act(async () => {
      fireEvent.keyDown(menu, { key: 'Escape' });
    });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it('opens from the keyboard and chooses with the arrows and Enter', async () => {
    const onChange = vi.fn();
    select(3, { onChange });
    act(() => trigger().focus());
    await act(async () => {
      fireEvent.keyDown(trigger(), { key: 'ArrowDown' });
      fireEvent.keyUp(trigger(), { key: 'ArrowDown' });
    });
    const menu = await screen.findByRole('menu');
    const first = within(menu).getAllByRole('menuitemradio')[0] as HTMLElement;
    await act(async () => {
      fireEvent.keyDown(first, { key: 'ArrowDown' });
    });
    await act(async () => {
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Enter' });
      fireEvent.keyUp(document.activeElement as HTMLElement, { key: 'Enter' });
    });
    expect(onChange).toHaveBeenCalledWith('d0');
  });

  it('opens from the trigger\'s right edge when it sits in the right half of the window, and from its left edge otherwise', () => {
    expect(filterPlacement({ left: 1204, width: 180 }, 1440)).toBe('bottom end');
    expect(filterPlacement({ left: 556, width: 180 }, 800)).toBe('bottom end');
    expect(filterPlacement({ left: 103, width: 180 }, 1440)).toBe('bottom start');
    expect(filterPlacement({ left: 16, width: 180 }, 360)).toBe('bottom start');
    expect(FILTER_EDGE).toBe(16);
  });

  it('reads the trigger\'s box as it opens and still places the list below it', async () => {
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 1204, width: 180, right: 1384, top: 0, bottom: 32, height: 32, x: 1204, y: 0, toJSON: () => ({}) });
    const width = vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1440);
    try {
      select(3);
      await open();
      // the popover is placed below the trigger; its alignment (end) is in React Aria's position, which is not drawn in a test
      expect(document.querySelector('[data-component="popover"]')?.getAttribute('data-placement')).toBe('bottom');
    } finally {
      rect.mockRestore();
      width.mockRestore();
    }
  });

  it('keeps the trigger one fixed box and the list scrolling in the ScrollArea, one line to an option', async () => {
    const source = await moduleCss(new URL('./FilterSelect.module.css', import.meta.url));
    const rule = (selector: string) => new RegExp(`(?:^|\\n)\\s*${selector.replace(/[.[\]="]/g, '\\$&')}\\s*{([^}]*)}`).exec(source)?.[1] ?? '';
    expect(rule('.trigger')).toMatch(/max-inline-size:/);
    expect(rule('.trigger')).toMatch(/min-inline-size:/);
    expect(rule('.words')).toMatch(/white-space:\s*nowrap;/);
    expect(rule('.text')).toMatch(/white-space:\s*nowrap;/);
    expect(rule('.scroll')).toMatch(/max-block-size:\s*40svh;/);
    expect(rule('.tick')).toMatch(/visibility:\s*hidden;/);
    expect(source).not.toMatch(/\[data-hovered\]|:hover|overflow:\s*(auto|scroll)/);
    await open2();
  });
});

async function open2(): Promise<void> {
  select(60);
  await act(async () => {
    fireEvent.click(trigger());
  });
  expect(await screen.findByRole('menu')).toBeTruthy();
  expect(document.querySelector('[data-component="scroll-area"]')).not.toBeNull();
}
