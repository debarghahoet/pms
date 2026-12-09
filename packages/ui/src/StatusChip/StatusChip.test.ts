// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { StatusChip, type StatusTone } from './StatusChip.tsx';

afterEach(cleanup);

const chip = (): HTMLElement => document.querySelector<HTMLElement>('[data-component="status-chip"]')!;

describe('StatusChip', () => {
  it('is neutral by default and always carries its word', () => {
    render(h(StatusChip, { children: 'In progress' }));
    expect(chip().dataset['tone']).toBe('neutral');
    expect(chip().textContent).toBe('In progress');
    expect(chip().querySelector('svg')).toBeNull();
  });

  it.each<StatusTone>(['neutral', 'info', 'positive', 'warning', 'danger'])('marks the %s tone for the stylesheet', (tone) => {
    render(h(StatusChip, { tone, children: 'Status' }));
    expect(chip().dataset['tone']).toBe(tone);
  });

  it('puts a small decorative shape before the word', () => {
    render(h(StatusChip, { tone: 'warning', icon: 'triangle', children: 'At risk' }));
    const icon = chip().firstElementChild;
    expect(icon?.getAttribute('data-icon')).toBe('triangle');
    expect(icon?.getAttribute('data-size')).toBe('sm');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(chip().textContent).toBe('At risk');
  });
});
