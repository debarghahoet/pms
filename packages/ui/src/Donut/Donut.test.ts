// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { Donut, type DonutProps } from './Donut.tsx';

afterEach(cleanup);

const show = (props: Partial<DonutProps> = {}) => render(h(Donut, { label: 'Goals completed', value: 60, ...props }));
const arc = (): SVGCircleElement | null => document.querySelector<SVGCircleElement>('circle[class*="arc"]');
const donut = (): HTMLElement => document.querySelector<HTMLElement>('[data-component="donut"]')!;
const description = (): string => document.getElementById(donut().getAttribute('aria-describedby') ?? '')?.textContent ?? '';

describe('Donut', () => {
  it('is an image named by its label, with the figure in the middle and a summary', () => {
    show({ caption: 'of 12 goals' });
    expect(screen.getByRole('img', { name: 'Goals completed' })).toBe(donut());
    expect(donut().textContent).toContain('60%');
    expect(donut().textContent).toContain('of 12 goals');
    expect(description()).toBe('60% of 12 goals');
    expect([donut().dataset['tone'], donut().dataset['size']]).toEqual(['accent', 'md']);
  });

  it('fills that share of the ring, from 12 o\'clock', () => {
    show();
    expect(arc()?.getAttribute('stroke-dasharray')).toBe('60 40');
    expect(arc()?.getAttribute('pathLength')).toBe('100');
    expect(arc()?.getAttribute('transform')).toBe('rotate(-90 18 18)');
  });

  it('says the figure in the caller\'s words, and the summary in a sentence', () => {
    show({ value: 58.333, valueText: '7 of 12', summary: '7 of 12 goals completed', tone: 'positive', size: 'sm' });
    expect(donut().textContent).toContain('7 of 12');
    expect(description()).toBe('7 of 12 goals completed');
    expect(arc()?.getAttribute('stroke-dasharray')).toBe('58.333 41.667');
    expect([donut().dataset['tone'], donut().dataset['size']]).toEqual(['positive', 'sm']);
  });

  it('draws no arc at 0, a whole ring at 100, and clamps the rest', () => {
    const { rerender } = show({ value: 0 });
    expect(arc()).toBeNull();
    expect(donut().textContent).toContain('0%');
    rerender(h(Donut, { label: 'Goals completed', value: 250 }));
    expect(arc()?.getAttribute('stroke-dasharray')).toBe('100 0');
    expect(donut().textContent).toContain('100%');
    rerender(h(Donut, { label: 'Goals completed', value: Number.NaN }));
    expect(arc()).toBeNull();
  });
});
