// @vitest-environment happy-dom
// The charts and their small parts: the geometry they share, a callout held inside its frame at the first and last column, a crosshair
// that follows the arrow keys, and the names and sentences every chart carries so no figure is colour alone.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { AreaChart } from './AreaChart/AreaChart.tsx';
import { AvatarStack } from './AvatarStack/AvatarStack.tsx';
import { Callout } from './Callout/Callout.tsx';
import { ChartTooltip } from './ChartTooltip/ChartTooltip.tsx';
import { clampCallout, columnPath, monotonePath, niceTicks, shareOf } from './chartMath.ts';
import { ColumnChart, fitLabels } from './ColumnChart/ColumnChart.tsx';
import { Gauge } from './Gauge/Gauge.tsx';
import { SegmentBar } from './SegmentBar/SegmentBar.tsx';
import { SegmentedControl } from './SegmentedControl/SegmentedControl.tsx';
import { declarations, moduleCss } from './testing/moduleCss.ts';

afterEach(cleanup);

describe('chart geometry', () => {
  it('draws a monotone curve that never leaves the range of its points', () => {
    const d = monotonePath([{ x: 0, y: 10 }, { x: 10, y: 10 }, { x: 20, y: 0 }]);
    const ys = [...d.matchAll(/[CM]([-\d. ]+)/g)].flatMap((m) => (m[1] ?? '').trim().split(' ').map(Number).filter((_, i) => i % 2 === 1));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(10); // a flat run stays flat: no dip between equal values
    expect(monotonePath([])).toBe('');
  });

  it('gives round ticks from 0 to a top at or above the largest value', () => {
    expect(niceTicks(92)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(19).at(-1)).toBeGreaterThanOrEqual(19);
    expect(niceTicks(0)).toEqual([0, 0.25, 0.5, 0.75, 1]);
  });

  it('rounds a column\'s top corners only, and less when it is short', () => {
    expect(columnPath(0, 0, 20, 40, 8)).toBe('M0 40V8Q0 0 8 0H12Q20 0 20 8V40Z');
    expect(columnPath(0, 38, 20, 2, 8)).toContain('Q'); // a 2 px stub still closes
  });

  it('keeps a callout inside its frame, leaning in at the first and last column with its pointer still on the bar', () => {
    expect(clampCallout(300, 100, 600)).toEqual({ centre: 300, shift: 0 }); // the middle: centred
    const first = clampCallout(20, 100, 600);
    expect(first.centre).toBe(54); // 50 wide to the left + 4 of edge
    expect(first.shift).toBe(-34); // the pointer sits left of centre, over the bar
    const last = clampCallout(590, 100, 600);
    expect(last.centre).toBe(546);
    expect(last.shift).toBe(44);
    expect(shareOf(1, 3)).toBe(33);
    expect(shareOf(1, 0)).toBe(0);
  });
});

describe('the x labels of a column chart', () => {
  const grades = ['Outstanding', 'Exceeds', 'Meets', 'Partially', 'Needs'];
  it('stay whole while they fit, are cut to what fits with an ellipsis, and are thinned below four characters', () => {
    expect(fitLabels(grades, 120)).toEqual(grades); // 120 wide each: room for 17 characters
    expect(fitLabels(grades, 46)).toEqual(['Outst…', 'Excee…', 'Meets', 'Parti…', 'Needs']); // 6 characters fit: no label touches the next
    const months = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    expect(fitLabels(months, 40)).toEqual(months);
    const thin = fitLabels(grades, 20); // room for two characters: every other label or fewer, whole
    expect(thin.filter((label) => label !== null).length).toBeLessThan(grades.length);
    for (const label of thin) expect(label === null || grades.includes(label)).toBe(true);
  });
});

describe('ColumnChart', () => {
  const props = { label: 'Targets by month', categories: ['Jul', 'Aug', 'Sep', 'Oct'], values: [10, 40, 80, 120], reference: { value: 100, label: 'Target 100%' }, max: 120 };

  it('is named and summarised in words, with the current column\'s callout, and a callout for the first and last bar that stays in the frame', () => {
    render(h(ColumnChart, props));
    expect(screen.getByRole('group', { name: 'Targets by month' }).textContent).toContain('Oct: 120');
    const frame = document.querySelector('[role="application"]') as HTMLElement;
    const callout = (): HTMLElement => document.querySelector('[data-component="callout"]') as HTMLElement;
    expect(callout().textContent).toContain('Oct: 120');
    act(() => frame.focus());
    fireEvent.keyDown(frame, { key: 'Home' });
    expect(callout().textContent).toContain('Jul: 10');
    const left = Number.parseFloat((callout().parentElement as HTMLElement).style.getPropertyValue('--x'));
    expect(left).toBeGreaterThan(0); // the first column's callout is held inside the frame, not centred on a bar at the edge
    fireEvent.keyDown(frame, { key: 'End' });
    expect(Number.parseFloat((callout().parentElement as HTMLElement).style.getPropertyValue('--x'))).toBeLessThan(100);
  });

  it('shows the empty text, in the box, when there is nothing to draw', () => {
    render(h(ColumnChart, { ...props, values: [null, null, null, null], emptyText: 'No grades yet.' }));
    expect(screen.getByText('No grades yet.')).toBeTruthy();
  });
});

describe('AreaChart', () => {
  const series = [
    { id: 'a', label: 'Mine', tone: 'primary' as const, values: [10, 20, 30, 40] },
    { id: 'b', label: 'My team', tone: 'secondary' as const, values: [5, 15, 25, 35] },
  ];
  const props = { label: 'Goal progress', categories: ['1 Oct', '8 Oct', '15 Oct', '22 Oct'], series, max: 100, format: (v: number) => `${Math.round(v)}%` };

  it('names itself and says each line in words', () => {
    render(h(AreaChart, props));
    const group = screen.getByRole('group', { name: 'Goal progress' });
    expect(group.textContent).toContain('Mine went from 10% on 1 Oct to 40% on 22 Oct.');
    expect(group.textContent).toContain('My team went from 5% on 1 Oct to 35% on 22 Oct.');
  });

  it('moves a crosshair with the arrow keys and says the values in a card and to a screen reader, and lets go on Escape', () => {
    render(h(AreaChart, props));
    const frame = document.querySelector('[role="application"]') as HTMLElement;
    act(() => frame.focus());
    expect(document.querySelector('[data-component="chart-tooltip"]')?.textContent).toContain('40%'); // at the newest point
    fireEvent.keyDown(frame, { key: 'ArrowLeft' });
    expect(document.querySelector('[data-component="chart-tooltip"]')?.textContent).toContain('30%');
    expect(document.querySelectorAll('circle').length).toBeGreaterThanOrEqual(2); // a dot on each series
    fireEvent.keyDown(frame, { key: 'Escape' });
    expect(document.querySelector('[data-component="chart-tooltip"]')).toBeNull();
  });

  it('draws columns instead when asked, each growing from its baseline', () => {
    render(h(AreaChart, { ...props, kind: 'columns' }));
    expect(document.querySelector('[data-component="area-chart"]')?.getAttribute('data-kind')).toBe('columns');
    expect(document.querySelectorAll('[data-motion="grow"]').length).toBe(8);
  });
});

describe('the chart frame (ui-standards: chart card)', () => {
  const frames = {
    AreaChart: new URL('./AreaChart/AreaChart.module.css', import.meta.url),
    ColumnChart: new URL('./ColumnChart/ColumnChart.module.css', import.meta.url),
  };

  it.each(Object.entries(frames))('%s draws faint dashed gridlines and 12 faint axis text, the same frame as every other chart', async (_name, url) => {
    const source = await moduleCss(url);
    const grid = declarations(source, '.grid').join('\n');
    expect(grid).toMatch(/stroke:\s*var\(--color-chart-grid\);/);
    expect(grid).toMatch(/stroke-dasharray:\s*2 3;/);
    const axis = declarations(source, '.tick,\n  .xLabel').join('\n');
    expect(axis).toMatch(/fill:\s*var\(--color-chart-axis\);/); // quiet, yet 4.5:1: DESIGN.md's chart-axis-canvas pair
    expect(axis).toMatch(/font-size:\s*var\(--text-xs\);/);
  });

  it('keeps the axis text in SVG, which axe\'s color-contrast rule does not check, so the faint ink cannot fail it', () => {
    const { container } = render(h(AreaChart, {
      label: 'Goal progress', categories: ['1 Oct', '8 Oct'], max: 100, format: (v: number) => `${Math.round(v)}%`,
      series: [{ id: 'a', label: 'Mine', tone: 'primary' as const, values: [10, 20] }],
    }));
    const axis = [...container.querySelectorAll('[class*="tick"], [class*="xLabel"]')];
    expect(axis.length).toBeGreaterThan(0);
    expect(axis.every((el) => el.tagName.toLowerCase() === 'text')).toBe(true);
  });
});

describe('the small parts', () => {
  it('a gauge is an image with a name and its figure in words', () => {
    render(h(Gauge, { value: 62, label: 'Review cycle completion', caption: 'of steps done' }));
    const img = screen.getByRole('img', { name: 'Review cycle completion' });
    expect(img.textContent).toContain('62%');
    expect(img.textContent).toContain('of steps done');
  });

  it('a segment bar names every part and its share in the legend', () => {
    render(h(SegmentBar, { label: 'Reviews by step', data: [{ label: 'Done', value: 6 }, { label: 'Started', value: 3 }, { label: 'Not started', value: 1 }] }));
    const group = screen.getByRole('group', { name: 'Reviews by step' });
    expect(group.textContent).toContain('60%');
    expect(group.textContent).toContain('Done 6');
  });

  it('a tooltip is a title and a dot, a name and a value for each series; a callout is a pill with a pointer', () => {
    render(h(ChartTooltip, { title: 'Week of 2 Nov', rows: [{ label: 'Mine', value: '62%' }, { label: 'My team', value: '50%', tone: 'secondary' }] }));
    expect(screen.getByText('Week of 2 Nov')).toBeTruthy();
    expect(screen.getByText('62%')).toBeTruthy();
    cleanup();
    render(h(Callout, { shift: 12, children: 'Dec: 85%' }));
    const pill = document.querySelector('[data-component="callout"]') as HTMLElement;
    expect(pill.textContent).toBe('Dec: 85%');
    expect((pill.querySelector('[aria-hidden="true"]') as HTMLElement).style.transform).toBe('translateX(calc(-50% + 12px))');
  });

  it('an avatar stack shows at most three people in one neutral tint and counts the rest', () => {
    render(h(AvatarStack, { people: ['Ann A', 'Bo B', 'Cy C', 'Di D', 'Ed E'], label: 'People in the meeting' }));
    const stack = screen.getByRole('group', { name: 'People in the meeting' });
    expect(stack.querySelectorAll('[data-component="avatar"]')).toHaveLength(3);
    expect([...stack.querySelectorAll('[data-component="avatar"]')].every((a) => a.getAttribute('data-tint') === '0')).toBe(true);
    expect(stack.textContent).toContain('+2');
    expect(stack.querySelector('[data-size="md"]')).not.toBeNull(); // never smaller than 32, so two initials never clip
  });

  it('a segmented control is one radio group with one choice, and an icon-only option keeps its name', () => {
    const picks: string[] = [];
    render(h(SegmentedControl, { 'aria-label': 'Chart type', value: 'area', onChange: (id: string) => picks.push(id), options: [{ id: 'area', label: 'Line', icon: 'line-chart', iconOnly: true }, { id: 'columns', label: 'Columns', icon: 'chart', iconOnly: true }] }));
    expect(screen.getByRole('radiogroup', { name: 'Chart type' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Line' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'Columns' }));
    expect(picks).toEqual(['columns']);
  });
});
