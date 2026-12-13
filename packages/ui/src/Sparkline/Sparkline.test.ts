// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { Sparkline, type SparklineProps, describeTrend } from './Sparkline.tsx';

afterEach(cleanup);

const show = (props: Partial<SparklineProps> = {}) => render(h(Sparkline, { label: 'Goals on track, last 6 weeks', values: [4, 6, 5, 8, 9, 12], ...props }));
const svg = (): SVGElement => document.querySelector<SVGElement>('[data-component="sparkline"]')!;
const coordinates = (d: string): [number, number][] => [...d.matchAll(/(-?\d+\.?\d*) (-?\d+\.?\d*)/g)].map((m) => [Number(m[1]), Number(m[2])]);

describe('Sparkline', () => {
  it('is an image named by its label and described by a plain-text summary', () => {
    show();
    const chart = screen.getByRole('img', { name: 'Goals on track, last 6 weeks' });
    expect(chart).toBe(svg());
    const described = document.getElementById(chart.getAttribute('aria-describedby') ?? '');
    expect(described?.textContent).toBe('6 values, from 4 to 12: up 8.');
  });

  it('takes the caller\'s summary instead', () => {
    show({ summary: 'Up 8 goals since March.' });
    expect(document.getElementById(svg().getAttribute('aria-describedby') ?? '')?.textContent).toBe('Up 8 goals since March.');
  });

  it('draws the line from the oldest value to the newest, the largest at the top, inside the box', () => {
    show();
    const line = document.querySelector('path[class*="line"]')?.getAttribute('d') ?? '';
    const points = coordinates(line);
    expect(points).toHaveLength(6);
    const xs = points.map((p) => p[0]);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(points[0]?.[0]).toBeGreaterThan(0);
    expect(points[5]?.[0]).toBeLessThan(128);
    expect(Math.min(...points.map((p) => p[1]))).toBe(points[5]?.[1]); // 12 is the top
    expect(Math.max(...points.map((p) => p[1]))).toBe(points[0]?.[1]); // 4 is the bottom
    expect(svg().getAttribute('viewBox')).toBe('0 0 128 32');
  });

  it('puts an end dot on the last value, unless turned off', () => {
    const { unmount } = show();
    const dot = document.querySelector('circle');
    const last = coordinates(document.querySelector('path[class*="line"]')?.getAttribute('d') ?? '').at(-1);
    expect([Number(dot?.getAttribute('cx')), Number(dot?.getAttribute('cy'))]).toEqual(last);
    unmount();
    show({ endDot: false });
    expect(document.querySelector('circle')).toBeNull();
  });

  it('draws a flat series on the middle line, a single value as a dot, and no data as an empty box', () => {
    const { unmount } = show({ values: [5, 5, 5] });
    const ys = new Set(coordinates(document.querySelector('path[class*="line"]')?.getAttribute('d') ?? '').map((p) => p[1]));
    expect([...ys]).toEqual([16]);
    unmount();
    const one = show({ values: [7] });
    expect(document.querySelector('path[class*="line"]')).toBeNull();
    expect(document.querySelector('circle')).not.toBeNull();
    one.unmount();
    show({ values: [] });
    expect(document.querySelector('path')).toBeNull();
    expect(document.querySelector('circle')).toBeNull();
    expect(svg().getAttribute('viewBox')).toBe('0 0 128 32'); // the same box
  });

  it('ignores values that are not numbers', () => {
    show({ values: [1, Number.NaN, 3] });
    expect(coordinates(document.querySelector('path[class*="line"]')?.getAttribute('d') ?? '')).toHaveLength(2);
  });

  it('describes a trend in words', () => {
    expect(describeTrend([])).toBe('No data yet.');
    expect(describeTrend([3])).toBe('One value: 3.');
    expect(describeTrend([3, 3])).toBe('2 values, from 3 to 3: no change.');
    expect(describeTrend([10, 7])).toBe('2 values, from 10 to 7: down 3.');
  });

  it('holds a 4:1 box and colours only through tokens', async () => {
    const css = await moduleCss(new URL('./Sparkline.module.css', import.meta.url));
    expect(declarations(css, '.root').join()).toContain('aspect-ratio: 4 / 1');
    expect(declarations(css, '.root').join()).toContain('inline-size: calc(var(--space-12) * 2)'); // 96 wide, so 96 by 24 at most (ui-standards 6)
    for (const tone of ['positive', 'warning', 'danger']) expect(css).toContain(`.root[data-tone="${tone}"]`);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|var\(--(gray|blue|green|amber|red)-/i);
  });
});
