// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { moduleCss } from '../testing/moduleCss.ts';
import { ChartLegend } from './ChartLegend.tsx';

afterEach(cleanup);

describe('ChartLegend', () => {
  it('names each series, with its mark, as a list item', () => {
    render(h(ChartLegend, { items: [{ label: 'Mine', tone: 'primary', shape: 'line' }, { label: 'Company', tone: 'secondary' }] }));
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Mine', 'Company']);
  });

  it('carries each series\' total after its name, so the legend is also the summary', () => {
    render(h(ChartLegend, { items: [{ label: 'Mine', tone: 'primary', total: '57%' }, { label: 'Company', tone: 'secondary', total: '1,234,567' }, { label: 'Target', tone: 'muted', shape: 'dash' }] }));
    const items = screen.getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['Mine57%', 'Company1,234,567', 'Target']);
    expect(items[0]?.querySelectorAll('span')).toHaveLength(3); // mark, name, total
    expect(items[2]?.querySelectorAll('span')).toHaveLength(2); // no total: no empty box
  });

  it('draws the total in the ink colour in tabular figures, the name in the muted one: a label is never darker than its value', async () => {
    const source = await moduleCss(new URL('./ChartLegend.module.css', import.meta.url));
    expect(/\.total\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/color:\s*var\(--color-text\);/);
    expect(/\.total\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/font-variant-numeric:\s*var\(--font-numeric\);/);
    expect(/\.item\s*{([^}]*)}/.exec(source)?.[1]).toMatch(/color:\s*var\(--color-text-muted\);/);
  });

  it('draws nothing for a chart with no series', () => {
    render(h(ChartLegend, { items: [] }));
    expect(document.querySelector('[data-component="chart-legend"]')).toBeNull();
  });
});
