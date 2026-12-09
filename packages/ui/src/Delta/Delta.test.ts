// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Delta, type DeltaProps } from './Delta.tsx';

afterEach(cleanup);

const delta = (): HTMLElement => document.querySelector<HTMLElement>('[data-component="delta"]')!;
const visible = (): string => delta().querySelector('[aria-hidden="true"]:not(svg)')?.textContent ?? '';
const spoken = (): string => [...delta().children].filter((n) => n.getAttribute('aria-hidden') !== 'true' && n.tagName !== 'svg').map((n) => n.textContent).join(' ');
const show = (props: DeltaProps) => render(h(Delta, props));

describe('Delta', () => {
  it('says a rise with an arrow, a plus sign and words, and is positive when up is good', () => {
    show({ value: 4, unit: 'points', period: 'vs last cycle' });
    expect(delta().dataset['direction']).toBe('up');
    expect(delta().dataset['tone']).toBe('positive');
    expect(delta().querySelector('[data-icon="arrow-up-right"]')).not.toBeNull();
    expect(visible()).toBe('+4 points');
    expect(spoken()).toContain('Up 4 points');
    expect(spoken()).toContain('vs last cycle');
  });

  it('says a fall with a minus sign and a down arrow, and warns when up is good', () => {
    show({ value: -2.5, unit: 'goals' });
    expect(delta().dataset['direction']).toBe('down');
    expect(delta().dataset['tone']).toBe('danger');
    expect(delta().querySelector('[data-icon="arrow-down-left"]')).not.toBeNull();
    expect(visible()).toBe('−2.5 goals');
    expect(spoken()).toContain('Down 2.5 goals');
  });

  it('turns the judgement round for a figure where down is good, and drops it for none', () => {
    const { rerender } = show({ value: -3, unit: 'items', goodDirection: 'down' });
    expect(delta().dataset['tone']).toBe('positive');
    rerender(h(Delta, { value: 3, unit: 'items', goodDirection: 'down' }));
    expect(delta().dataset['tone']).toBe('danger');
    rerender(h(Delta, { value: 3, unit: 'items', goodDirection: 'none' }));
    expect(delta().dataset['tone']).toBe('neutral');
  });

  it('sets a percent sign against the number, and says no change with a dash', () => {
    const { rerender } = show({ value: 12, unit: '%' });
    expect(visible()).toBe('+12%');
    rerender(h(Delta, { value: 0, unit: 'points', period: 'vs last cycle' }));
    expect(delta().dataset['direction']).toBe('flat');
    expect(delta().dataset['tone']).toBe('neutral');
    expect(delta().querySelector('[data-icon="dash"]')).not.toBeNull();
    expect(visible()).toBe('No change');
    expect(spoken()).toContain('No change');
    expect(spoken()).toContain('vs last cycle');
  });

  it('reads a change that rounds to zero as no change, and groups digits for en-IN', () => {
    const { rerender } = show({ value: 0.04, unit: 'points' });
    expect(delta().dataset['direction']).toBe('flat');
    rerender(h(Delta, { value: 123456, unit: 'goals' }));
    expect(visible()).toBe('+1,23,456 goals');
  });

  it('judges zero on what is shown, whatever the format', () => {
    const { rerender } = show({ value: 0, format: { style: 'percent' } });
    expect(delta().dataset['direction']).toBe('flat');
    rerender(h(Delta, { value: 0.04, format: { style: 'percent' } }));
    expect(delta().dataset['direction']).toBe('up');
    expect(visible()).toBe('+4%');
    rerender(h(Delta, { value: 0, format: { style: 'currency', currency: 'INR' } }));
    expect(delta().dataset['direction']).toBe('flat');
  });

  it('treats a value that is not a number as no change', () => {
    show({ value: Number.NaN });
    expect(delta().dataset['direction']).toBe('flat');
    expect(screen.getByText('No change', { selector: '[aria-hidden="true"]' })).toBeTruthy();
  });
});
