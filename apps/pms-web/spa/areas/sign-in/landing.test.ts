// @vitest-environment happy-dom
// The sign-in page as an overview of the product (SCR-01): what is inside, how a quarter runs, who it is for, and the
// geometry of the preview's chart. Synthetic content only.
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { signedOut } from '../../testing/fakeWorker.ts';
import { HEIGHT, WIDTH, areaPath, linePath, pointsOf } from './landing/chartPath.ts';
import { AUDIENCES, AUDIENCES_SECTION, CLOSING, MODULES, MODULES_SECTION, PREVIEW, QUARTER_SECTION, QUARTER_STEPS } from './landing/copy.ts';

beforeEach(() => mountAnnouncer());
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  document.title = '';
});

const section = (name: string): HTMLElement => screen.getByRole('region', { name });

describe('the overview', () => {
  it('has a section for each part, in order, and one h1', async () => {
    await openApp('/sign-in', signedOut());
    const headings = [...document.querySelectorAll('main h1, main h2')].map((node) => node.textContent);
    expect(headings).toEqual(['Sign in', MODULES_SECTION.title, QUARTER_SECTION.title, AUDIENCES_SECTION.title, CLOSING.title]);
  });

  it('shows six module cards, each with a title and one line', async () => {
    await openApp('/sign-in', signedOut());
    const cards = within(section(MODULES_SECTION.title)).getAllByRole('listitem');
    expect(cards).toHaveLength(6);
    expect(MODULES).toHaveLength(6);
    for (const [index, module] of MODULES.entries()) {
      const card = cards[index] as HTMLElement;
      expect(within(card).getByRole('heading', { level: 3 }).textContent).toBe(module.title);
      expect(card.querySelectorAll('p')).toHaveLength(1);
      expect(card.textContent).toContain(module.text);
      expect(module.text.length).toBeLessThanOrEqual(60); // one line in a third of 1280
    }
  });

  it('lists the quarter as seven steps in order', async () => {
    await openApp('/sign-in', signedOut());
    const steps = within(section(QUARTER_SECTION.title)).getAllByRole('listitem');
    expect(steps.map((step) => step.textContent)).toEqual(QUARTER_STEPS.map((step, index) => `${index + 1}${step}`));
  });

  it('gives employees, managers and HR admins up to three points each', async () => {
    await openApp('/sign-in', signedOut());
    expect(AUDIENCES.map((audience) => audience.title)).toEqual(['Employees', 'Managers', 'HR admins']);
    for (const audience of AUDIENCES) {
      expect(audience.points.length).toBeGreaterThan(0);
      expect(audience.points.length).toBeLessThanOrEqual(3);
      expect(screen.getByRole('heading', { level: 3, name: audience.title })).toBeTruthy();
    }
  });

  it('ends with a quiet sign-in and the footer line', async () => {
    await openApp('/sign-in', signedOut());
    const closing = section(CLOSING.title);
    expect(within(closing).getByRole('button', { name: CLOSING.action })).toBeTruthy();
    expect(screen.getByText(CLOSING.footer).tagName).toBe('FOOTER');
  });

  it("builds the preview's KPI strip from the kit's tile and Delta, so a good rise is green as in the app", async () => {
    await openApp('/sign-in', signedOut());
    const preview = document.querySelector('[data-component="landing-preview"]') as HTMLElement;
    const tiles = [...preview.querySelectorAll('[data-component="kpi-strip-item"]')];
    expect(tiles).toHaveLength(PREVIEW.kpis.length);
    expect(preview.querySelectorAll('[data-component="delta"]')).toHaveLength(PREVIEW.kpis.length);
    // every change in the preview is a rise in a measure where more is better: the kit colours it by meaning, green
    expect([...preview.querySelectorAll('[data-component="delta"]')].map((delta) => [delta.getAttribute('data-direction'), delta.getAttribute('data-tone')])).toEqual(
      PREVIEW.kpis.map(() => ['up', 'positive']),
    );
    expect(tiles[0]?.getAttribute('data-tone')).toBe('positive'); // goal progress, a status number: its value takes the colour
    expect(preview.textContent).toContain(PREVIEW.period);
  });

  it("makes the goal tile the chart's latest point and its change the chart's change over the stated span", () => {
    const { weeks, callout } = PREVIEW.chart;
    const tile = PREVIEW.kpis[0];
    const span = Number(/^vs (\d+) weeks ago$/.exec(PREVIEW.period)?.[1]);
    expect(span).toBeGreaterThan(0);
    expect(tile?.value).toBe(weeks.at(-1));
    expect(tile?.delta).toBe((weeks.at(-1) ?? 0) - (weeks.at(-1 - span) ?? 0));
    expect(callout).toBe(`W${weeks.length} · ${tile?.value}%`);
    // the tree's company row is the same figure, and the department row is the average of the people under it
    const [company, department, ...people] = PREVIEW.goals.rows;
    expect(company?.percent).toBe(tile?.value);
    expect(department?.percent).toBe(Math.round(people.reduce((sum, row) => sum + row.percent, 0) / people.length));
    // its unit agrees with its change
    expect(tile?.deltaUnit).toBe(tile?.delta === 1 ? 'pt' : 'pts');
  });

  it('draws the preview from invented names and numbers', () => {
    const owners = PREVIEW.goals.rows.map((row) => row.meta).join(' ');
    expect(owners).not.toMatch(/@|\d/);
    expect(PREVIEW.goals.rows.map((row) => row.depth)).toEqual([0, 1, 2, 2]);
    expect(PREVIEW.chart.weeks.every((value) => value >= 0 && value <= 100)).toBe(true);
  });
});

describe('the preview chart', () => {
  const points = pointsOf(PREVIEW.chart.weeks, PREVIEW.chart.length);

  it('places the weeks across the box and the values up it', () => {
    expect(points).toHaveLength(PREVIEW.chart.weeks.length);
    expect(points[0]).toEqual({ x: 0, y: HEIGHT - 0.04 * HEIGHT });
    const last = points.at(-1);
    // 8 of 12 weeks across and 72 of 100 up: where the stylesheet puts the marker and the callout (66.7%, 28%)
    expect(((last?.x ?? 0) / WIDTH) * 100).toBeCloseTo(66.7, 1);
    expect(((last?.y ?? 0) / HEIGHT) * 100).toBeCloseTo(28, 5);
  });

  it('writes a smooth line through every point and an area closed along the bottom', () => {
    const line = linePath(points);
    expect(line.startsWith('M0 ')).toBe(true);
    expect(line.match(/C/g)).toHaveLength(points.length - 1);
    expect(areaPath(points).endsWith(`L0 ${HEIGHT}Z`)).toBe(true);
    expect(linePath([])).toBe('');
    expect(areaPath([])).toBe('');
  });
});
