// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { COUNT_UP_STEPS, CountUp, type CountUpProps, forgetCounted, motionToken } from './CountUp.tsx';

// tokens.css is not loaded in a unit test, so the root carries the token the way tokens.css sets it (200ms; 0ms under reduced motion)
const COUNT_UP_MS = COUNT_UP_STEPS * 200;
let reduced = false;
beforeEach(() => {
  reduced = false;
  forgetCounted();
  document.documentElement.style.setProperty('--motion-slow', '200ms');
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query.includes('reduce'), media: query, addEventListener: () => undefined, removeEventListener: () => undefined }));
});
afterEach(() => {
  document.documentElement.style.removeProperty('--motion-slow');
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const live = (): string => document.querySelector('[data-component="count-up"] > span:last-child')?.textContent ?? '';
const spoken = (): string => document.querySelector('[data-component="count-up"] > span:first-child')?.textContent ?? '';
const size = (): string => document.querySelector('[data-component="count-up"] > span:nth-child(2)')?.textContent ?? '';
const show = (props: CountUpProps) => h(CountUp, props);

describe('CountUp', () => {
  it('has the final figure in its accessible text and its size box from the first render, formatted for en-IN', () => {
    render(show({ value: 1234567 }));
    expect(spoken()).toBe('12,34,567');
    expect(size()).toBe('12,34,567');
    expect(document.querySelectorAll('[data-component="count-up"] [aria-hidden="true"]')).toHaveLength(2);
  });

  it('counts from 0 to the value over two motion-slow steps, then stands on it', () => {
    render(show({ value: 100 }));
    expect(COUNT_UP_MS).toBe(400);
    expect(live()).toBe('0');
    act(() => vi.advanceTimersByTime(160));
    const midway = Number(live());
    expect(midway).toBeGreaterThan(0);
    expect(midway).toBeLessThan(100);
    act(() => vi.advanceTimersByTime(COUNT_UP_MS));
    expect(live()).toBe('100');
  });

  it('counts once, on the first data, from a given start; a later change shows at once, and so does a later visit to the page', () => {
    const { rerender, unmount } = render(show({ value: 40, from: 10 }));
    expect(live()).toBe('10');
    act(() => vi.advanceTimersByTime(COUNT_UP_MS + 50));
    expect(live()).toBe('40');
    rerender(show({ value: 90, from: 10 }));
    expect(live()).toBe('90');
    expect(spoken()).toBe('90');
    unmount();
    render(show({ value: 90 }));
    expect(live()).toBe('90');
  });

  it('counts every figure of the first visit together', () => {
    render(h('div', null, show({ value: 100 }), show({ value: 200 })));
    const all = [...document.querySelectorAll('[data-component="count-up"] > span:last-child')].map((node) => node.textContent);
    expect(all).toEqual(['0', '0']);
  });

  it('keeps the box when the figure shrinks: a start wider than the final figure is shown at once, never counted over its neighbours', () => {
    const { rerender } = render(show({ value: 1000 }));
    act(() => vi.advanceTimersByTime(COUNT_UP_MS + 50));
    rerender(show({ value: 5 }));
    expect(size()).toBe('5');
    expect(live()).toBe('5');
    rerender(show({ value: 80 })); // later changes show at once, so the counting copy never outgrows the box
    expect(live()).toBe('80');
    rerender(show({ value: 30 }));
    expect(live()).toBe('30');
  });

  it('does not restart for a new options object with the same options', () => {
    const { rerender } = render(show({ value: 50, format: { maximumFractionDigits: 0 } }));
    act(() => vi.advanceTimersByTime(COUNT_UP_MS + 50));
    rerender(show({ value: 50, format: { maximumFractionDigits: 0 } }));
    expect(live()).toBe('50');
  });

  it('formats with the caller\'s options', () => {
    render(show({ value: 0.256, format: { style: 'percent', maximumFractionDigits: 1 }, duration: 0 }));
    expect(spoken()).toBe('25.6%');
    expect(live()).toBe('25.6%');
  });

  it('shows the value at once under reduced motion, and when asked for no duration', () => {
    reduced = true;
    const { rerender } = render(show({ value: 80 }));
    expect(live()).toBe('80');
    rerender(show({ value: 20 }));
    expect(live()).toBe('20');
  });

  it('takes its duration from the motion token: a longer token counts longer, a 0 token (reduced motion in tokens.css) shows the value at once, a given duration wins', () => {
    document.documentElement.style.setProperty('--motion-slow', '500ms');
    const { unmount } = render(show({ value: 100 }));
    act(() => vi.advanceTimersByTime(COUNT_UP_MS + 50)); // 450 ms: past 2 x 200, short of 2 x 500
    expect(Number(live())).toBeLessThan(100);
    act(() => vi.advanceTimersByTime(1000));
    expect(live()).toBe('100');
    unmount();
    document.documentElement.style.setProperty('--motion-slow', '0ms');
    render(show({ value: 100 }));
    expect(live()).toBe('100');
    cleanup();
    forgetCounted();
    document.documentElement.style.setProperty('--motion-slow', '0ms');
    render(show({ value: 100, duration: 300 }));
    expect(live()).toBe('0');
    act(() => vi.advanceTimersByTime(350));
    expect(live()).toBe('100');
  });

  it('reads a motion token in ms or s, and says NaN where there is none', () => {
    document.documentElement.style.setProperty('--motion-slow', '0.2s');
    expect(motionToken('--motion-slow')).toBe(200);
    document.documentElement.style.setProperty('--motion-slow', '120ms');
    expect(motionToken('--motion-slow')).toBe(120);
    expect(motionToken('--motion-nothing')).toBeNaN();
  });

  it('has no literal duration in its source', async () => {
    const source = await moduleCss(new URL('./CountUp.tsx', import.meta.url));
    expect(source).not.toMatch(/=\s*400\b/);
    expect(source).toMatch(/--motion-slow/);
  });

  it('stops counting when it is removed', () => {
    const { unmount } = render(show({ value: 100 }));
    unmount();
    expect(() => vi.advanceTimersByTime(1000)).not.toThrow();
  });

  it('keeps tabular figures and draws the counting copy out of flow', async () => {
    const css = await moduleCss(new URL('./CountUp.module.css', import.meta.url));
    expect(declarations(css, '.root').join()).toContain('font-variant-numeric: var(--font-numeric)');
    expect(declarations(css, '.live').join()).toContain('position: absolute');
    expect(declarations(css, '.size').join()).toContain('visibility: hidden');
  });
});
