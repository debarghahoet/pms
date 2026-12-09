// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { type ReactElement, createElement as h, createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NumberField, type NumberFieldProps } from './NumberField.tsx';

afterEach(cleanup);

const describedBy = (el: HTMLElement): string[] =>
  (el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? `missing ${id}`);

function target(extra: Partial<NumberFieldProps> = {}): ReactElement {
  return h(NumberField, { label: 'Monthly target', ...extra });
}

/** Types the text and leaves the field, which is when a number field commits. */
function commit(text: string): HTMLInputElement {
  const input = screen.getByRole<HTMLInputElement>('textbox');
  act(() => input.focus());
  act(() => fireEvent.change(input, { target: { value: text } }));
  act(() => input.blur());
  return input;
}

describe('NumberField in its Field (CMP-20)', () => {
  it('is a text input with a numeric keyboard, named by its label, inside one bordered box', () => {
    render(target({ placeholder: '0' }));
    const input = screen.getByRole('textbox', { name: 'Monthly target' });
    expect(input.getAttribute('type')).toBe('text');
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(input.getAttribute('placeholder')).toBe('0');
    expect(input.parentElement?.dataset['size']).toBe('md');
    expect(input.closest('[data-component="number-field"]')).not.toBeNull();
    // the bordered box carries the focus ring
    act(() => input.focus());
    expect(input.parentElement?.hasAttribute('data-focus-within')).toBe(true);
  });

  it('groups a number as en-IN writes it, with no locale provider around it', () => {
    render(target({ defaultValue: 5900000 }));
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('59,00,000');
  });

  it('reports the number when it is committed, and writes it back grouped', () => {
    const onChange = vi.fn();
    render(target({ onChange }));
    const input = commit('1250000');
    expect(onChange).toHaveBeenCalledWith(1250000);
    expect(input.value).toBe('12,50,000');
  });

  it('reports null when the field is emptied, and shows a controlled null as empty', () => {
    const onChange = vi.fn();
    const view = render(target({ value: 40, onChange }));
    const input = commit('');
    expect(onChange).toHaveBeenCalledWith(null);
    view.rerender(target({ value: null, onChange }));
    expect(input.value).toBe('');
    view.rerender(target({ value: 75, onChange }));
    expect(input.value).toBe('75');
  });

  it('brings a number back inside min and max when it is committed', () => {
    const onChange = vi.fn();
    render(target({ min: 0, max: 100, onChange }));
    expect(commit('250').value).toBe('100');
    expect(onChange).toHaveBeenLastCalledWith(100);
  });

  it('steps with the arrow keys by `step`', () => {
    const onChange = vi.fn();
    render(target({ defaultValue: 10, step: 5, onChange }));
    const input = screen.getByRole<HTMLInputElement>('textbox');
    act(() => input.focus());
    act(() => fireEvent.keyDown(input, { key: 'ArrowUp' }));
    expect(onChange).toHaveBeenLastCalledWith(15);
    expect(input.value).toBe('15');
  });

  it('shows the unit after the number, inside the box, and reads it with the guidance and the error', () => {
    render(target({ unit: 'leads', description: 'Qualified leads for the month.', errorMessage: 'Enter a target of 1 or more.' }));
    const input = screen.getByRole('textbox');
    expect(input.nextElementSibling?.textContent).toBe('leads');
    expect(input.parentElement?.contains(input.nextElementSibling)).toBe(true);
    expect(describedBy(input).sort()).toEqual(['Enter a target of 1 or more.', 'Qualified leads for the month.', 'leads']);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.parentElement?.hasAttribute('data-invalid')).toBe(true); // the bordered box
  });

  it('has no unit element, and no description, without a unit', () => {
    render(target());
    const input = screen.getByRole('textbox');
    expect(input.nextElementSibling).toBeNull();
    expect(input.getAttribute('aria-describedby')).toBeNull();
  });

  it('formats with the caller\'s options: decimals, or a currency', () => {
    render(target({ defaultValue: 5900000, formatOptions: { style: 'currency', currency: 'INR', maximumFractionDigits: 0 } }));
    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('₹59,00,000');
  });

  it('hands its ref to the input, and offers sm for table rows', () => {
    const ref = createRef<HTMLInputElement>();
    render(target({ ref, size: 'sm' }));
    expect(ref.current).toBe(screen.getByRole('textbox'));
    expect(ref.current?.parentElement?.dataset['size']).toBe('sm');
    // @ts-expect-error isDisabled is deferred, as TextField's is
    h(NumberField, { label: 'Monthly target', isDisabled: true });
  });
});
