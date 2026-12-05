// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SKELETON_DELAY_MS, SKELETON_ROWS, SkeletonBar, useSkeleton } from './Skeleton.tsx';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// A component with its own loading state, as 11 §11.6 asks: one box, two states.
function Summary({ loading }: { loading: boolean }) {
  return h('section', { 'data-testid': 'region', ...useSkeleton(loading) },
    h('h2', null, 'Open tasks'), // a known label renders as real text in the skeleton (rule 3)
    h('p', null, loading ? h(SkeletonBar, { width: '40%' }) : '12'),
  );
}

const region = (): HTMLElement => document.querySelector<HTMLElement>('[data-testid="region"]')!;

describe('Skeleton (CMP-27)', () => {
  it('uses the rule\'s numbers: 300 ms, 5 rows', () => {
    expect(SKELETON_DELAY_MS).toBe(300);
    expect(SKELETON_ROWS).toBe(5);
  });

  it('is busy and keeps its box from the first render, but paints nothing for 300 ms', () => {
    render(h(Summary, { loading: true }));
    expect(region().getAttribute('aria-busy')).toBe('true');
    expect(region().getAttribute('data-skeleton')).toBe('pending');
    expect(region().style.visibility).toBe('hidden'); // paints nothing, keeps its box
    expect(region().textContent).toBe('Open tasks'); // in the DOM from the start: nothing is inserted later
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS - 1));
    expect(region().getAttribute('data-skeleton')).toBe('pending');
    act(() => vi.advanceTimersByTime(1));
    expect(region().getAttribute('data-skeleton')).toBe('shown');
    expect(region().style.visibility).toBe('');
  });

  it('replaces the bars with data in the same element, and clears the busy flag', () => {
    const { rerender } = render(h(Summary, { loading: true }));
    const before = region();
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(h(Summary, { loading: false }));
    expect(region()).toBe(before);
    expect(region().hasAttribute('aria-busy')).toBe(false);
    expect(region().hasAttribute('data-skeleton')).toBe(false);
    expect(region().textContent).toBe('Open tasks12');
  });

  it('never flashes a skeleton for a load under 300 ms', () => {
    const { rerender } = render(h(Summary, { loading: true }));
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS - 50));
    rerender(h(Summary, { loading: false }));
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(region().hasAttribute('data-skeleton')).toBe(false);
  });

  it('starts the 300 ms again on the next load', () => {
    const { rerender } = render(h(Summary, { loading: true }));
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(h(Summary, { loading: false }));
    rerender(h(Summary, { loading: true }));
    expect(region().getAttribute('data-skeleton')).toBe('pending');
  });

  it('draws a bar hidden from assistive tech, at the width asked for', () => {
    render(h(Summary, { loading: true }));
    const bar = document.querySelector<HTMLElement>('[data-component="skeleton-bar"]')!;
    expect(bar.getAttribute('aria-hidden')).toBe('true');
    expect(bar.style.getPropertyValue('--bar')).toBe('40%');
    expect(bar.textContent).toBe('');
  });
});
