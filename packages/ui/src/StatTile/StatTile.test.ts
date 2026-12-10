// @vitest-environment happy-dom
import { act, cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SKELETON_DELAY_MS } from '../Skeleton/Skeleton.tsx';
import { moduleCss } from '../testing/moduleCss.ts';
import { StatTile } from './StatTile.tsx';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const tile = (): HTMLElement => document.querySelector<HTMLElement>('[data-component="stat-tile"]')!;
const lines = (): string[] => [...tile().children].map((p) => p.textContent ?? '');

describe('StatTile', () => {
  it('is a group named by its label, with the figure and unit on one line', () => {
    render(h(StatTile, { label: 'Goals on track', value: '8', unit: 'of 12' }));
    expect(screen.getByRole('group', { name: 'Goals on track' })).toBe(tile());
    expect(lines()).toEqual(['Goals on track', '8of 12']);
    expect(tile().dataset['tone']).toBe('neutral');
    expect(tile().dataset['surface']).toBe('card');
  });

  it('keeps a zero figure', () => {
    render(h(StatTile, { label: 'Overdue', value: 0 }));
    expect(lines()).toEqual(['Overdue', '0']);
  });

  it('shows the helper with a direction shape, and reserves its line even when it is empty', () => {
    const { rerender } = render(h(StatTile, { label: 'Feedback received', value: '14', helper: '3 more than last month', trend: 'up', tone: 'positive' }));
    expect(lines()).toEqual(['Feedback received', '14', '3 more than last month']);
    expect(tile().dataset['tone']).toBe('positive');
    expect(tile().querySelector('[data-icon="chevron"]')?.getAttribute('data-direction')).toBe('up');
    rerender(h(StatTile, { label: 'Feedback received', value: '14', helper: '' }));
    expect(tile().children).toHaveLength(3); // the helper line stays in the box
    rerender(h(StatTile, { label: 'Feedback received', value: '14' }));
    expect(tile().children).toHaveLength(2);
  });

  it('draws a dash for a flat trend', () => {
    render(h(StatTile, { label: 'Reviews due', value: '2', helper: 'No change', trend: 'flat' }));
    expect(tile().querySelector('[data-icon="dash"]')).not.toBeNull();
  });

  it('while loading keeps the label and the same three lines, with bars in place of the figure and helper', () => {
    const { rerender } = render(h(StatTile, { label: 'Open one-on-ones', value: '', helper: '', loading: true }));
    expect(tile().getAttribute('aria-busy')).toBe('true');
    expect(tile().children).toHaveLength(3);
    expect(lines()).toEqual(['Open one-on-ones', '', '']);
    expect(tile().querySelectorAll('[data-component="skeleton-bar"]')).toHaveLength(2);
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(tile().dataset['skeleton']).toBe('shown');
    const before = tile();
    rerender(h(StatTile, { label: 'Open one-on-ones', value: '5', helper: '2 this week' }));
    expect(tile()).toBe(before);
    expect(tile().hasAttribute('aria-busy')).toBe(false);
    expect(lines()).toEqual(['Open one-on-ones', '5', '2 this week']);
  });

  it('counts up to a number when asked, with the final figure in its accessible text from the start', () => {
    document.documentElement.style.setProperty('--motion-slow', '200ms'); // the count takes its time from this token, which tokens.css sets
    const { rerender } = render(h(StatTile, { label: 'Goals on track', value: 1234, countUp: true, unit: 'of 12' }));
    const count = tile().querySelector('[data-component="count-up"]');
    expect(count?.textContent).toContain('1,234'); // en-IN grouping, the final figure first, for assistive tech
    expect(count?.querySelector('[aria-hidden="true"]:last-child')?.textContent).toBe('0'); // the counting copy starts at 0
    act(() => vi.advanceTimersByTime(500));
    expect(count?.querySelector('[aria-hidden="true"]:last-child')?.textContent).toBe('1,234');
    rerender(h(StatTile, { label: 'Goals on track', value: '1,234', countUp: true }));
    expect(tile().querySelector('[data-component="count-up"]')).toBeNull(); // a string is shown as it is
    document.documentElement.style.removeProperty('--motion-slow');
  });
  it('pads its card surface by --space-card, the same as a Card, and keeps its lines --space-tight apart', async () => {
    const fs = (await import(/* @vite-ignore */ 'node:fs/promises' as string)) as { readFile: (path: string, enc: 'utf8') => Promise<string> };
    const root = (globalThis as unknown as { process: { cwd(): string } }).process.cwd();
    const source = await fs.readFile(`${root}${decodeURIComponent(new URL('./StatTile.module.css', import.meta.url).pathname)}`, 'utf8');
    expect(/\.root\[data-surface="card"\]\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/padding:\s*var\(--space-card\);/);
    expect(/\.root\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/gap:\s*var\(--space-tight\);/);
  });
  it('draws a tile in at most three text sizes (ui-standards 1.5): 14 label and unit, 24 figure, 12 helper', async () => {
    const source = await moduleCss(new URL('./StatTile.module.css', import.meta.url));
    const sizes = new Set([...source.matchAll(/font-size:\s*var\(--(text-[\w-]+)\)/g)].map((match) => match[1]));
    expect(sizes.size).toBeLessThanOrEqual(3);
  });
});
