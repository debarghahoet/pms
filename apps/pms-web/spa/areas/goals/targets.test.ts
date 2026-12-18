// @vitest-environment happy-dom
// The Targets section of a goal's drawer, through the fake Worker: each target that counts toward the goal as one bar with its
// pace tick under its metric and person, opening in the Targets drawer; a line for those the person may not open; nothing
// for a goal no target counts toward; and the heading outline staying whole.
import { WS_OKR_ENDPOINTS, type WsOkrGoalTarget } from '@pms/contracts/api';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { fakeId, on } from '../../testing/fakeWorker.ts';
import { GOALS } from './copy.ts';
import { detailOf, goal, installAreaHooks, openGoals, REPORT, withDetail } from './fixtures.ts';

installAreaHooks();

const summary = goal(1, { title: 'Ship the billing rewrite' });
const target = (n: number, more: Partial<WsOkrGoalTarget> = {}): WsOkrGoalTarget => ({
  id: fakeId(300 + n),
  metricName: `Releases shipped ${n}`,
  subject: REPORT,
  periodLabel: 'Q4 2026',
  achievementPercent: 40,
  elapsedPercent: 71,
  pace: 'behind',
  ...more,
});
const withTargets = (targets: WsOkrGoalTarget[], targetCount = targets.length) =>
  withDetail(on(WS_OKR_ENDPOINTS['API-202'], () => detailOf(summary, { targets, targetCount }))).worker;

const open = async (worker: ReturnType<typeof withTargets>): Promise<HTMLElement> => {
  await openGoals(worker, `/goals?objective=${summary.id}`);
  const drawer = await screen.findByRole('dialog', { name: 'Ship the billing rewrite' });
  await within(drawer).findByRole('heading', { name: GOALS.drawer.children.title });
  return drawer;
};

describe('Goals: the targets that count toward a goal', () => {
  it('lists each as one bar with its pace tick, named by its metric, with the person and period under it', async () => {
    const drawer = await open(withTargets([target(1), target(2, { pace: 'ahead', achievementPercent: 130, elapsedPercent: 71 })]));
    const section = within(drawer).getByRole('heading', { name: GOALS.drawer.targets.title }).parentElement as HTMLElement;
    const items = within(section).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    const first = within(items[0] as HTMLElement);
    expect(first.getByRole('link', { name: 'Releases shipped 1' }).getAttribute('href')).toBe(`/targets?target=${fakeId(301)}`);
    expect(first.getByText(GOALS.drawer.targets.line('Report A1', 'Q4 2026'))).toBeTruthy();
    expect(first.getByText('40%')).toBeTruthy();
    // one bar, never two, whose tick is where the pace says it should be
    const bars = first.getAllByRole('progressbar');
    expect(bars).toHaveLength(1);
    expect(bars[0]?.getAttribute('aria-valuetext')).toBe(GOALS.drawer.targets.valueText(40, 71));
    expect(bars[0]?.getAttribute('data-tone')).toBe('warning');
    expect(bars[0]?.querySelector('[data-part="tick"]')).not.toBeNull();
    // 130% is a bar filled to the end, and its figure says 130
    const second = within(items[1] as HTMLElement);
    expect(second.getByText('130%')).toBeTruthy();
    expect(second.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
    expect(second.getByRole('progressbar').getAttribute('data-tone')).toBe('positive');
    expect(within(section).getByText(GOALS.drawer.targets.note)).toBeTruthy();
  });

  it('says how many more count that the person may not open, and keeps the key results as they were', async () => {
    const drawer = await open(withTargets([target(1)], 3));
    expect(within(drawer).getByText(GOALS.drawer.targets.hidden(2, true))).toBeTruthy();
    expect(within(drawer).getByRole('tab', { name: new RegExp(GOALS.drawer.tabs.keyResults) })).toBeTruthy();
  });

  it('says only that targets count, when none of them is the person’s to open', async () => {
    const drawer = await open(withTargets([], 1));
    expect(within(drawer).getByText(GOALS.drawer.targets.hidden(1, false))).toBeTruthy();
    expect(within(drawer).queryByRole('link', { name: /Releases shipped/ })).toBeNull();
  });

  it('draws nothing for a goal no target counts toward', async () => {
    const drawer = await open(withTargets([]));
    expect(within(drawer).queryByRole('heading', { name: GOALS.drawer.targets.title })).toBeNull();
  });

  it('keeps the drawer’s headings in order: its sections are one level under its title', async () => {
    const drawer = await open(withTargets([target(1)]));
    const levels = [...drawer.querySelectorAll('h1, h2, h3, h4, h5, h6')].map((h) => Number(h.tagName.slice(1)));
    expect(levels.some((level, index) => index > 0 && level > (levels[index - 1] ?? 0) + 1)).toBe(false);
  });
});
