// @vitest-environment happy-dom
// The sign-in page in the pilot (pilot branch): the words and the preview describe the KPI site, with no goals, OKRs or 1:1s and no number, percentage or
// name in the preview; the full product's page keeps its own words. The router names the product, so both are mounted in one build.
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mountAnnouncer, openApp, unmountAnnouncer } from '../../testing/app.ts';
import { signedOut } from '../../testing/fakeWorker.ts';
import { SIGN_IN_PAGE } from './copy.ts';
import { PILOT_AUDIENCES, PILOT_MODULES, PILOT_PREVIEW, PILOT_SIGN_IN_PAGE, PILOT_STEPS } from './landing/pilotCopy.ts';

beforeEach(() => mountAnnouncer());
afterEach(() => {
  cleanup();
  unmountAnnouncer();
  document.title = '';
});

const page = (): string => (document.querySelector('main') ?? document.body).textContent ?? '';

describe('the pilot sign-in page', () => {
  it('says what the KPI site is, and keeps the invited-only line and the one h1', async () => {
    await openApp('/sign-in', signedOut(), 'pilot');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Sign in');
    expect(screen.getByText(PILOT_SIGN_IN_PAGE.headline)).toBeTruthy();
    expect(screen.getByText(PILOT_SIGN_IN_PAGE.lead)).toBeTruthy();
    expect(screen.getByText(SIGN_IN_PAGE.note)).toBeTruthy();
  });

  it('calls the monthly entry a check-in, never a note, and promises no fixed month: a KPI may be checked in every 2 months or quarterly (P12)', async () => {
    const words = JSON.stringify([PILOT_SIGN_IN_PAGE, PILOT_MODULES, PILOT_STEPS, PILOT_AUDIENCES]);
    expect(words).not.toMatch(/\bnotes?\b/i);
    expect(JSON.stringify([PILOT_SIGN_IN_PAGE.lead, PILOT_MODULES, PILOT_STEPS, PILOT_AUDIENCES])).not.toMatch(/each month|every month/i); // the headline's "how each month is going" is about progress, not a cadence
    await openApp('/sign-in', signedOut(), 'pilot');
    expect(page()).not.toMatch(/\bnotes?\b/i);
    expect(page()).toMatch(/check-ins?/);
  });

  it('has no goals, OKRs or 1:1s anywhere on it; the full product has them', async () => {
    await openApp('/sign-in', signedOut(), 'pilot');
    expect(page()).not.toMatch(/goals?|okr|1:1/i);
    cleanup();
    await openApp('/sign-in', signedOut(), 'full');
    expect(page()).toMatch(/goals/i);
    expect(page()).toMatch(/OKR/);
    expect(page()).toMatch(/1:1/);
    expect(screen.getByText(SIGN_IN_PAGE.headline)).toBeTruthy();
  });

  it("lists the pilot's three areas, each with one line, in What's inside", async () => {
    await openApp('/sign-in', signedOut(), 'pilot');
    const cards = within(screen.getByRole('region', { name: "What's inside" })).getAllByRole('listitem');
    expect(cards.map((card) => within(card).getByRole('heading', { level: 3 }).textContent)).toEqual(['My KPIs', 'My team', 'Self feedback']);
    for (const [index, module] of PILOT_MODULES.entries()) {
      expect((cards[index] as HTMLElement).querySelectorAll('p')).toHaveLength(1);
      expect(module.text.length).toBeLessThanOrEqual(60); // one line in a third of 1280
    }
  });

  it('runs four steps and gives each audience up to three points', async () => {
    await openApp('/sign-in', signedOut(), 'pilot');
    const steps = within(screen.getByRole('region', { name: 'How it runs' })).getAllByRole('listitem');
    expect(steps.map((step) => step.textContent)).toEqual(PILOT_STEPS.map((step, index) => `${index + 1}${step}`));
    expect(PILOT_AUDIENCES.map((a) => a.title)).toEqual(['Employees', 'Managers', 'Admins']);
    for (const audience of PILOT_AUDIENCES) expect(audience.points.length).toBeLessThanOrEqual(3);
  });

  it('previews a KPI table of three invented rows, hidden and inert, with no number, percentage or name', async () => {
    await openApp('/sign-in', signedOut(), 'pilot');
    const preview = document.querySelector('[data-component="landing-preview"]') as HTMLElement;
    expect(preview.getAttribute('aria-hidden')).toBe('true');
    expect(preview.hasAttribute('inert')).toBe(true);
    expect(preview.querySelector('[data-component="kpi-strip-item"]')).toBeNull();
    const table = within(preview).getByRole('table', { hidden: true });
    expect([...table.querySelectorAll('thead th')].map((th) => th.textContent)).toEqual(['KPI', 'Period', 'Latest rating']);
    expect(table.querySelectorAll('tbody tr')).toHaveLength(3);
    expect(preview.textContent).toContain('Beyond expectations · Nov 2026')
    expect(preview.textContent).toMatch(/Not started|Off track|On track/);
    // the ratings are the product's chips (a word with its shape), not plain text
    expect(preview.querySelectorAll('[data-component="status-chip"]')).toHaveLength(3);
    expect(preview.textContent).not.toMatch(/%|\bW\d|\b\d+ of \d+/);
    // the only digits are the periods' years and quarters, which are dates, not figures
    expect(PILOT_PREVIEW.rows.map((row) => row.ratedFor).join(' ').replace(/(Q\d|H\d|20\d\d)/g, '')).not.toMatch(/\d/);
  });
});
