// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h, createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DateInput, type DateInputProps } from './DateInput.tsx';

afterEach(cleanup);

const describedBy = (el: HTMLElement): string[] =>
  (el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? `missing ${id}`);
const input = (label: string): HTMLInputElement => screen.getByLabelText<HTMLInputElement>(label);

describe('DateInput (CMP-09) in its Field (CMP-20)', () => {
  it('is a native date input named by its label with the zone, its range set and said in words, md', () => {
    const ref = createRef<HTMLInputElement>();
    render(h(DateInput, { label: 'Check-in date (IST)', min: '2027-02-01', max: '2027-02-26', description: 'Between Mon 1 Feb and today.', ref }));
    const date = input('Check-in date (IST)');
    expect([date.type, date.min, date.max, date.dataset['size']]).toEqual(['date', '2027-02-01', '2027-02-26', 'md']);
    expect(ref.current).toBe(date);
    expect(describedBy(date)).toEqual(['Between Mon 1 Feb and today.']);
    expect(date.closest('[data-component="date-input"]')).not.toBeNull();
  });

  it('reports the native yyyy-mm-dd value', () => {
    const onChange = vi.fn();
    render(h(DateInput, { label: 'Check-in date (IST)', defaultValue: '2027-02-12', onChange }));
    const date = input('Check-in date (IST)');
    expect(date.value).toBe('2027-02-12');
    fireEvent.change(date, { target: { value: '2027-02-15' } });
    expect(onChange).toHaveBeenCalledWith('2027-02-15');
  });

  it('reads the caller\'s range error after the guidance and marks itself invalid', () => {
    render(h(DateInput, {
      label: 'Check-in date (IST)',
      description: 'Between Mon 1 Feb and today.',
      errorMessage: 'The date must be between Mon 1 Feb and today.',
    }));
    const date = input('Check-in date (IST)');
    expect(describedBy(date)).toEqual(['Between Mon 1 Feb and today.', 'The date must be between Mon 1 Feb and today.']);
    expect(date.hasAttribute('data-invalid')).toBe(true);
  });

  it('takes a time for the maintenance notice, and sm inside table rows', () => {
    render(h(DateInput, { label: 'Starts (IST)', type: 'time', size: 'sm' }));
    expect([input('Starts (IST)').type, input('Starts (IST)').dataset['size']]).toEqual(['time', 'sm']);
  });

  it('needs the range in words whenever it has one, and has no disabled or read-only state yet', () => {
    // @ts-expect-error a range without its words: native pickers don't announce limits (12)
    const silent: DateInputProps = { label: 'x', min: '2027-02-01' };
    // @ts-expect-error disabled (paused mode) is decided with that mode
    const paused: DateInputProps = { label: 'x', isDisabled: true };
    expect([silent.label, paused.label]).toEqual(['x', 'x']);
  });
});
