// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { declarations, moduleCss } from '../testing/moduleCss.ts';
import { BarChart, type BarChartProps } from './BarChart.tsx';

afterEach(cleanup);

const teams: BarChartProps['data'] = [
  { label: 'Platform', value: 12 },
  { label: 'Growth', value: 9, valueText: '9 of 12' },
  { label: 'Support', value: 3, tone: 'warning' },
];
const show = (props: Partial<BarChartProps> = {}) => render(h(BarChart, { label: 'Goals by team', data: teams, ...props }));
const fill = (row: HTMLElement): string => row.querySelector<HTMLElement>('span[aria-hidden] > span')?.style.getPropertyValue('--bar') ?? '';

describe('BarChart', () => {
  it('is a group named by its label, with one labelled row and value in text for each bar', () => {
    show();
    const chart = screen.getByRole('group', { name: 'Goals by team' });
    const rows = within(chart).getAllByRole('listitem');
    expect(rows.map((r) => [...r.children].filter((c) => c.getAttribute('aria-hidden') !== 'true').map((c) => c.textContent))).toEqual([
      ['Platform', '12'], ['Growth', '9 of 12'], ['Support', '3'],
    ]);
    expect(chart.dataset['variant']).toBe('bars');
    expect(rows.map((r) => r.dataset['tone'])).toEqual(['accent', 'accent', 'warning']);
  });

  it('sizes each bar against the largest value, or against `max`', () => {
    const { unmount } = show();
    expect(within(screen.getByRole('group')).getAllByRole('listitem').map(fill)).toEqual(['100%', '75%', '25%']);
    unmount();
    show({ max: 24 });
    expect(within(screen.getByRole('group')).getAllByRole('listitem').map(fill)).toEqual(['50%', '37.5%', '12.5%']);
  });

  it('counts negative and non-finite values as 0 and never divides by zero', () => {
    show({ data: [{ label: 'A', value: -4 }, { label: 'B', value: Number.NaN }] });
    expect(within(screen.getByRole('group')).getAllByRole('listitem').map(fill)).toEqual(['0%', '0%']);
  });

  it('is described by the caller\'s summary when given one', () => {
    show({ summary: 'Platform has the most goals.' });
    const chart = screen.getByRole('group', { name: 'Goals by team' });
    expect(document.getElementById(chart.getAttribute('aria-describedby') ?? '')?.textContent).toBe('Platform has the most goals.');
  });

  it('says so when there is no data, in the same group', () => {
    show({ data: [], emptyText: 'No goals yet.' });
    expect(screen.getByRole('group', { name: 'Goals by team' }).textContent).toBe('No goals yet.');
  });

  describe('stacked', () => {
    const status: BarChartProps['data'] = [
      { label: 'On track', value: 8, tone: 'positive' },
      { label: 'At risk', value: 3, tone: 'warning' },
      { label: 'Behind', value: 1, tone: 'danger' },
      { label: 'Not started', value: 0 },
    ];

    it('splits one bar in proportion and lists every part with its figure and share in a legend', () => {
      show({ variant: 'stacked', label: 'Goal status', data: status });
      const chart = screen.getByRole('group', { name: 'Goal status' });
      const items = within(chart).getAllByRole('listitem');
      expect(items.map((i) => i.textContent)).toEqual(['On track8 (67%)', 'At risk3 (25%)', 'Behind1 (8%)', 'Not started0 (0%)']);
      const segments = chart.querySelector<HTMLElement>('[aria-hidden="true"] > div');
      expect(segments?.style.gridTemplateColumns).toBe('8fr 3fr 1fr'); // a part of 0 draws no segment
      expect(segments?.children).toHaveLength(3);
      expect([...(segments?.children ?? [])].map((s) => (s as HTMLElement).dataset['tone'])).toEqual(['positive', 'warning', 'danger']);
      expect(chart.dataset['variant']).toBe('stacked');
    });

    it('gives parts without a tone different ones, in order, and survives a total of 0', () => {
      const { unmount } = show({ variant: 'stacked', data: [{ label: 'A', value: 1 }, { label: 'B', value: 1 }] });
      expect([...document.querySelectorAll<HTMLElement>('[data-tone]')].map((n) => n.dataset['tone'])).toEqual(['accent', 'positive', 'accent', 'positive']);
      unmount();
      show({ variant: 'stacked', data: [{ label: 'A', value: 0 }] });
      expect(screen.getByRole('listitem').textContent).toBe('A0');
    });
  });

  it('moves the fills by transform only, on the motion tokens, and keeps the figures tabular', async () => {
    const css = await moduleCss(new URL('./BarChart.module.css', import.meta.url));
    expect(css.match(/transition-property:\s*([^;]+);/g)?.every((d) => /:\s*(opacity|transform)(, (opacity|transform))?;/.test(d))).toBe(true);
    expect(css.match(/transition-duration:\s*([^;]+);/g)?.every((d) => d.includes('var(--motion-'))).toBe(true);
    expect(declarations(css, '.figure').join()).toContain('font-variant-numeric: var(--font-numeric)');
  });
});
