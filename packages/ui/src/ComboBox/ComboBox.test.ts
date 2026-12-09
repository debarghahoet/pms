// @vitest-environment happy-dom
import '../testing/documentInstanceof.ts';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { type ReactElement, createElement as h, createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ComboBox, type ComboBoxItem, type ComboBoxProps } from './ComboBox.tsx';

afterEach(cleanup);

const describedBy = (el: HTMLElement): string[] =>
  (el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? `missing ${id}`);

// synthetic people, by role label
const PEOPLE: ComboBoxItem[] = [
  { id: 'p1', label: 'Tech Manager A', description: 'Tech' },
  { id: 'p2', label: 'Tech Engineer B', description: 'Tech' },
  { id: 'p3', label: 'Marketing Lead C' },
];

function owner(extra: Partial<ComboBoxProps> = {}): ReactElement {
  return h(ComboBox, { label: 'Owner', items: PEOPLE, ...extra });
}

function type(text: string): HTMLInputElement {
  const input = screen.getByRole<HTMLInputElement>('combobox');
  act(() => input.focus());
  act(() => fireEvent.change(input, { target: { value: text } }));
  return input;
}

describe('ComboBox in its Field (CMP-20)', () => {
  it('is a combobox named by its label, closed until it is used', () => {
    render(owner({ placeholder: 'Search people' }));
    const input = screen.getByRole('combobox', { name: 'Owner' });
    expect(input.getAttribute('placeholder')).toBe('Search people');
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(input.closest('[data-component="combo-box"]')).not.toBeNull();
    // the bordered box carries the focus ring, and is no group of its own
    expect(input.parentElement?.getAttribute('role')).toBe('presentation');
    act(() => input.focus());
    expect(input.parentElement?.hasAttribute('data-focus-within')).toBe(true);
  });

  it('narrows its own list as the person types, in the Popover, with each option\'s description', () => {
    render(owner());
    type('tech');
    const list = screen.getByRole('listbox');
    expect(list.closest('[data-component="popover"]')).not.toBeNull();
    const options = within(list).getAllByRole('option');
    expect(options.map((o) => o.getAttribute('aria-label') ?? o.textContent)).toEqual(['Tech Manager ATech', 'Tech Engineer BTech']);
    expect(within(list).getByRole('option', { name: 'Tech Manager A' })).toBeTruthy(); // named by the label alone
    for (const option of options) expect(option.querySelector('[data-icon="check"]')).not.toBeNull(); // reserved in every option
  });

  it('chooses an option: reports its id, writes its label to the input and closes', () => {
    const onSelectionChange = vi.fn();
    render(owner({ onSelectionChange }));
    const input = type('mark');
    act(() => fireEvent.click(screen.getByRole('option', { name: 'Marketing Lead C' })));
    expect(onSelectionChange).toHaveBeenCalledWith('p3');
    expect(input.value).toBe('Marketing Lead C');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('opens from the keyboard and chooses with Enter', () => {
    const onSelectionChange = vi.fn();
    render(owner({ onSelectionChange }));
    const input = screen.getByRole<HTMLInputElement>('combobox');
    act(() => input.focus());
    act(() => fireEvent.keyDown(input, { key: 'ArrowDown' }));
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(3);
    act(() => fireEvent.keyDown(input, { key: 'Enter' }));
    expect(onSelectionChange).toHaveBeenCalledWith('p1');
    expect(input.value).toBe('Tech Manager A');
  });

  it('shows a controlled choice, and reports null when the input is emptied', () => {
    const onSelectionChange = vi.fn();
    render(owner({ selectedKey: 'p2', onSelectionChange }));
    expect(screen.getByRole<HTMLInputElement>('combobox').value).toBe('Tech Engineer B');
    type('');
    expect(onSelectionChange).toHaveBeenCalledWith(null);
  });

  it('fills in the chosen label when the list arrives after the field, as an edit form mounts it', () => {
    const onSelectionChange = vi.fn();
    const view = render(owner({ items: [], selectedKey: 'p2', onSelectionChange }));
    const input = screen.getByRole<HTMLInputElement>('combobox');
    expect(input.value).toBe('');
    view.rerender(owner({ selectedKey: 'p2', onSelectionChange }));
    expect(input.value).toBe('Tech Engineer B');
    expect(onSelectionChange).not.toHaveBeenCalled();
  });

  it('says so when nothing matches, in an open list', () => {
    render(owner({ emptyText: 'No people match' }));
    type('zzz');
    const list = screen.getByRole('listbox');
    // React Aria wraps the empty state in the listbox's one child, so the list stays a valid listbox
    expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['No people match']);
    expect(list.hasAttribute('data-empty')).toBe(true);
  });

  it('remote search: reports the text, shows the caller\'s items unfiltered, and says it is loading', () => {
    const onInputChange = vi.fn();
    const view = render(owner({ items: [], inputValue: '', onInputChange, isLoading: false }));
    type('lead');
    expect(onInputChange).toHaveBeenCalledWith('lead');
    // the search is running: the caller holds the text and has no results yet
    view.rerender(owner({ items: [], inputValue: 'lead', onInputChange, isLoading: true, loadingText: 'Searching people…' }));
    expect(screen.getByRole('listbox').textContent).toBe('Searching people…');
    expect(document.querySelector('[data-loading]')?.querySelector('[data-motion="spin"]')).not.toBeNull();
    // results arrive; one matched on something other than its label, and still shows
    view.rerender(owner({ items: [PEOPLE[2]!, PEOPLE[0]!], inputValue: 'lead', onInputChange, isLoading: false }));
    expect(within(screen.getByRole('listbox')).getAllByRole('option')).toHaveLength(2);
    expect(document.querySelector('[data-loading]')).toBeNull();
    expect(document.querySelector('[data-motion="spin"]')).toBeNull();
  });

  it('keeps the chevron and the indicator in the DOM at all times, so loading swaps them in place', () => {
    const view = render(owner());
    const toggle = (): Element => screen.getByRole('combobox').parentElement!.querySelector('button')!;
    const parts = (): (string | null)[] => [...toggle().querySelectorAll('[data-icon]')].map((i) => i.getAttribute('data-icon'));
    expect(parts()).toEqual(['chevron', 'spinner']);
    view.rerender(owner({ isLoading: true }));
    expect(parts()).toEqual(['chevron', 'spinner']);
  });

  it('shows the caller\'s error under the control, read after the guidance, and marks the field invalid', () => {
    render(owner({ description: 'The person who answers for this goal.', errorMessage: 'Choose an owner.' }));
    const input = screen.getByRole('combobox');
    expect(describedBy(input)).toEqual(['The person who answers for this goal.', 'Choose an owner.']);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.closest('[data-component="combo-box"]')!.hasAttribute('data-invalid')).toBe(true);
    expect(input.parentElement?.hasAttribute('data-invalid')).toBe(true); // the bordered box
  });

  it('hands its ref to the input, and offers sm for table rows', () => {
    const ref = createRef<HTMLInputElement>();
    render(owner({ ref, size: 'sm' }));
    const input = screen.getByRole('combobox');
    expect(ref.current).toBe(input);
    expect(input.parentElement?.dataset['size']).toBe('sm');
    // @ts-expect-error isDisabled is deferred, as Select's is
    h(ComboBox, { label: 'Owner', items: PEOPLE, isDisabled: true });
  });
});
