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
  it('break at their spaces into up to two lines and are never cut', () => {
    const grades = ['Outstanding', 'Exceeds expectations', 'Meets', 'Partially meets', 'Needs improvement'];
    const wide = fitLabels(grades, 220); // room for 32 characters: whole, one line each
    expect(wide.labels).toEqual(grades.map((g) => [g]));
    expect(wide.rows).toBe(1);
    const narrow = fitLabels(grades, 90); // room for 12 characters
    expect(narrow.labels).toEqual([['Outstanding'], ['Exceeds', 'expectations'], ['Meets'], ['Partially', 'meets'], ['Needs', 'improvement']]);
    expect(narrow.rows).toBe(2);
    for (const lines of narrow.labels) for (const line of lines ?? []) expect(line).not.toContain('…');
    expect(fitLabels(['one two three four five'], 30).labels[0]).toHaveLength(2); // never more than two lines: the rest joins the last
  });

  it('are thinned only when a single word is wider than its slot, and whole', () => {
    const months = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    expect(fitLabels(months, 40).labels).toEqual(months.map((m) => [m]));
    const thin = fitLabels(['Outstanding', 'Exceeds', 'Meets', 'Partially', 'Needs'], 20);
    expect(thin.labels.filter((label) => label !== null).length).toBeLessThan(5);
    expect(thin.thinned).toBe(true); // reported on the chart as data-labels-thinned, never silent
    expect(fitLabels(months, 40).thinned).toBe(false);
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

  it('keeps the pinned callout inside the plot, clear of the y labels and the right edge, at a phone width and a wide one', () => {
    const real = Element.prototype.getBoundingClientRect;
    try {
      for (const width of [264, 360, 900]) {
        Element.prototype.getBoundingClientRect = () => ({ width, height: 232, x: 0, y: 0, top: 0, left: 0, right: width, bottom: 232, toJSON: () => ({}) }) as DOMRect;
        render(h(ColumnChart, { label: 'Grades', categories: ['Needs improvement', 'Partially meets', 'Meets', 'Exceeds', 'Outstanding'], names: ['Needs improvement', 'Partially meets', 'Meets expectations', 'Exceeds expectations', 'Outstanding'], values: [20, 30, 40, 20, 10], markers: [10, 20, 30, 20, 10], max: 40 }));
        const frame = document.querySelector('[role="application"]') as HTMLElement;
        act(() => frame.focus());
        for (const key of ['Home', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'End']) {
          fireEvent.keyDown(frame, { key });
          const box = (document.querySelector('[data-component="callout"]') as HTMLElement).parentElement as HTMLElement;
          const centre = (Number.parseFloat(box.style.getPropertyValue('--x')) / 100) * width;
          const w = Number.parseFloat(box.style.getPropertyValue('--w'));
          expect(centre - w / 2, `${width} ${key} left`).toBeGreaterThanOrEqual(44); // the plot starts after the y labels
          expect(centre + w / 2, `${width} ${key} right`).toBeLessThanOrEqual(width - 12 + 0.01);
        }
        cleanup();
      }
    } finally {
      Element.prototype.getBoundingClientRect = real;
    }
  });

  it('reserves the room of its wrapped x labels from the data, so the plot does not move with the pointer', () => {
    render(h(ColumnChart, { label: 'Grades', categories: ['Needs improvement', 'Partially meets expectations', 'Meets', 'Exceeds', 'Outstanding'], values: [1, 2, 3, 4, 5], max: 5 }));
    const lines = document.querySelectorAll('text tspan');
    expect(lines.length).toBeGreaterThan(5); // some labels take more than one line
    const frame = document.querySelector('[role="application"]') as HTMLElement;
    const grid = (): string => [...document.querySelectorAll('line')].map((l) => l.getAttribute('y1')).join();
    const before = grid();
    act(() => frame.focus());
    fireEvent.keyDown(frame, { key: 'Home' });
    expect(grid()).toBe(before);
  });

  it('reads a wrapped x label as its words where its text is extracted, with the space between its lines taking no room', () => {
    render(h(ColumnChart, { label: 'Grades', categories: ['Needs improvement', 'Partially meets expectations', 'Meets'], values: [1, 2, 3], max: 5 }));
    const labels = [...document.querySelectorAll('text')].filter((node) => node.querySelector('tspan') !== null).map((node) => node.textContent);
    expect(labels).toContain('Needs improvement');
    expect(labels.some((text) => text === 'Needsimprovement')).toBe(false);
    for (const gap of document.querySelectorAll('text tspan[aria-hidden="true"]')) expect(gap.getAttribute('font-size')).toBe('0'); // no advance: the lines stay centred where they were
  });

  it('outlines every column that is not the current one with a 1 px accent line just inside its edge, and leaves the current one solid and the box as it was', () => {
    render(h(ColumnChart, props));
    const columns = [...document.querySelectorAll('path[class*="column"]')].filter((node) => !String(node.getAttribute('class')).includes('outline'));
    const outlines = [...document.querySelectorAll('path[class*="outline"]')];
    expect(columns.length).toBe(props.values.length);
    expect(outlines).toHaveLength(props.values.length - 1); // all but the current column
    const box = (d: string | null): number[] => (d ?? '').match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
    // each outline starts half a px inside its column's left edge and ends half a px short of its foot
    const first = outlines[0]?.getAttribute('d');
    const own = columns.find((c) => box(c.getAttribute('d'))[0] === (box(first ?? null)[0] ?? 0) - 0.5);
    expect(own).toBeTruthy();
    expect(box(first ?? null)[1]).toBe((box(own?.getAttribute('d') ?? null)[1] ?? 0) - 0.5);
    expect(document.querySelectorAll('path[class*="columnOn"]')).toHaveLength(1);
    expect(columns.filter((c) => c.getAttribute('fill') === null)).toHaveLength(1); // only the current one is solid
  });

  it('draws no solid column and no callout at rest when `current` is null, and shows them on the arrow keys', () => {
    render(h(ColumnChart, { ...props, current: null }));
    expect(document.querySelector('[data-component="callout"]')).toBeNull();
    expect(document.querySelectorAll('path[class*="columnOn"]')).toHaveLength(0);
    expect(screen.getByRole('group', { name: 'Targets by month' }).textContent).toContain('Oct: 120'); // the words still say the latest
    const frame = document.querySelector('[role="application"]') as HTMLElement;
    act(() => frame.focus());
    expect(document.querySelector('[data-component="callout"]')).toBeNull(); // focus alone shows nothing either
    fireEvent.keyDown(frame, { key: 'ArrowRight' });
    expect(document.querySelector('[data-component="callout"]')?.textContent).toContain('Jul: 10');
    fireEvent.keyDown(frame, { key: 'Escape' });
    expect(document.querySelector('[data-component="callout"]')).toBeNull();
    cleanup();
    render(h(ColumnChart, props)); // undefined stays the last column
    expect(document.querySelector('[data-component="callout"]')?.textContent).toContain('Oct: 120');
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

  it('draws columns instead when asked, with no movement of their own (data arriving only fades in, as the page does)', () => {
    render(h(AreaChart, { ...props, kind: 'columns' }));
    expect(document.querySelector('[data-component="area-chart"]')?.getAttribute('data-kind')).toBe('columns');
    expect(document.querySelectorAll('[data-motion]').length).toBe(0);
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

  it('an avatar stack shows at most three people on the one neutral fill and counts the rest', () => {
    render(h(AvatarStack, { people: ['Ann A', 'Bo B', 'Cy C', 'Di D', 'Ed E'], label: 'People in the meeting' }));
    const stack = screen.getByRole('group', { name: 'People in the meeting' });
    expect(stack.querySelectorAll('[data-component="avatar"]')).toHaveLength(3);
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
