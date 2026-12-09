// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { clampPercent } from '../format.ts';
import { ProgressBar } from './ProgressBar.tsx';

afterEach(cleanup);

const fill = (bar: HTMLElement): string => bar.querySelector<HTMLElement>('span > span > span')?.style.getPropertyValue('--bar') ?? '';

describe('ProgressBar', () => {
  it('is a progressbar named by its visible label, 0 to 100, with the value shown and announced', () => {
    render(h(ProgressBar, { label: 'Reach 500 sign-ups', value: 60 }));
    const bar = screen.getByRole('progressbar', { name: 'Reach 500 sign-ups' });
    expect(bar.getAttribute('aria-valuemin')).toBe('0');
    expect(bar.getAttribute('aria-valuemax')).toBe('100');
    expect(bar.getAttribute('aria-valuenow')).toBe('60');
    expect(bar.getAttribute('aria-valuetext')).toBe('60%');
    expect(bar.textContent).toBe('Reach 500 sign-ups60%');
    expect(fill(bar)).toBe('60%');
    expect(bar.dataset['tone']).toBe('accent');
    expect(bar.dataset['size']).toBe('md');
  });

  it('says the value in the caller\'s words when given them', () => {
    render(h(ProgressBar, { label: 'Lessons published', value: 25, valueText: '3 of 12', tone: 'warning', size: 'sm' }));
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuetext')).toBe('3 of 12');
    expect(bar.textContent).toContain('3 of 12');
    expect(bar.dataset['tone']).toBe('warning');
    expect(bar.dataset['size']).toBe('sm');
  });

  it('keeps its name and value for assistive tech when the label and the value are hidden', () => {
    render(h(ProgressBar, { label: 'Shorten release time', value: 33.4, hideLabel: true, hideValue: true }));
    const bar = screen.getByRole('progressbar', { name: 'Shorten release time' });
    expect(bar.textContent).toBe('');
    expect(bar.getAttribute('aria-valuenow')).toBe('33');
    expect(bar.getAttribute('aria-valuetext')).toBe('33%');
    expect(bar.dataset['label']).toBe('hidden');
  });

  it('clamps out-of-range and non-numeric values', () => {
    expect([-5, 0, 42.5, 100, 180, Number.NaN, Number.POSITIVE_INFINITY].map(clampPercent)).toEqual([0, 0, 42.5, 100, 100, 0, 0]);
    render(h(ProgressBar, { label: 'Over target', value: 140 }));
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuenow')).toBe('100');
    expect(fill(bar)).toBe('100%');
  });

  it('draws a pace tick across the track when given one, clamped, and hidden from assistive technology', () => {
    render(h(ProgressBar, { label: 'Achievement', value: 40, tick: 130 }));
    const tick = document.querySelector<HTMLElement>('[data-part="tick"]');
    expect(tick?.style.getPropertyValue('--tick')).toBe('100%');
    expect(tick?.getAttribute('aria-hidden')).toBe('true');
    cleanup();
    render(h(ProgressBar, { label: 'Achievement', value: 40 }));
    expect(document.querySelector('[data-part="tick"]')).toBeNull();
  });
});
