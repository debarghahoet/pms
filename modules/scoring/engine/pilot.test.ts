import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { validateProgramme, validateRatingDefinition } from '@pms/contracts';
import { addDays, type IsoDate } from '@pms/platform/time';
import { fraction, fromMilli } from './fraction.ts';
import type { KpiScorecard } from './metrics.ts';
import { suggestion } from './suggestion.ts';
import { weeklyScore, type Scorecard, type WeekInputs } from './weekly.ts';

// The merged pilot definitions (WI-LL-06), validated by the contracts' layers 1–3, drive the engine as published. The
// assertions hold for any values D8 settles, so publishing D8's weights and bands doesn't break this file.
// tsconfig.worker.json type-checks modules/ without Node's types; this file runs in vitest's Node project from the
// repository root, so it reads the YAML through an untyped import.
const fsModule = 'node:fs';
const { readFileSync } = (await import(fsModule)) as { readFileSync: (path: string, encoding: 'utf8') => string };
const load = (path: string): unknown => parse(readFileSync(path, 'utf8'));

const programme = validateProgramme(load('config/programmes/perf-marketing-weekly.yaml'));
const definition = validateRatingDefinition(load('config/company-rating/company-rating.yaml'));
const component = programme.value?.components.find((c): c is KpiScorecard => c.type === 'kpi_scorecard');
const scorecard: Scorecard | undefined = component && programme.value ? { component, scales: programme.value.scales } : undefined;

/** The entered metrics a KPI's value is computed from: itself, or a ratio's two sides; winner ads reads the ad rows. */
function enteredFrom(card: Scorecard, key: string): string[] {
  const metric = card.component.metrics.find((m) => m.key === key);
  if (metric?.kind === 'imported') return [key];
  if (metric?.kind === 'ratio_of') return [...enteredFrom(card, metric.numerator), ...enteredFrom(card, metric.denominator)];
  return [];
}

/** A complete week for a profile: every metric entered, every target and parameter set, from generated milli-units. */
function completeWeek(card: Scorecard, milli: readonly number[], ads: readonly [number, number][]): WeekInputs {
  const at = (i: number) => fromMilli(milli[i % milli.length] ?? 1);
  const values = Object.fromEntries(card.component.metrics.filter((m) => m.kind === 'imported').map((m, i) => [m.key, at(i)]));
  const targets = Object.fromEntries(card.component.metrics.map((m, i) => [m.key, fromMilli(1 + (milli[(i + 3) % milli.length] ?? 0))]));
  const parameters = Object.fromEntries(card.component.cycleParameters.map((p, i) => [p, at(i + 5)]));
  return { actuals: { values, ads: ads.map(([s, r]) => ({ spend: fromMilli(s), revenue: fromMilli(r) })) }, targets, parameters };
}

describe('the merged perf-marketing-weekly definition drives the engine (WI-LL-06 → WI-LL-32)', () => {
  it('validates, with a kpi_scorecard whose actuals the pod manager enters (D10, CFG-171)', () => {
    expect(programme.issues).toEqual([]);
    expect(component?.source).toBe('manager_entry');
    expect(scorecard).toBeDefined();
  });

  it('BR-44, PM-16: a complete week of every profile with KPIs scores from 1.00 to 5.00, exact at 2 decimals', () => {
    if (!scorecard) throw new Error('no scorecard');
    const profiles = scorecard.component.profiles.filter((p) => p.kpis !== null);
    expect(profiles.length).toBeGreaterThan(0);
    const milli = fc.integer({ min: 1, max: 10_000_000_000 });
    fc.assert(
      fc.property(fc.array(milli, { minLength: 1, maxLength: 12 }), fc.array(fc.tuple(milli, milli), { maxLength: 20 }), (values, ads) => {
        for (const profile of profiles) {
          const week = weeklyScore(scorecard, profile.key, completeWeek(scorecard, values, ads));
          if (week.state !== 'computed') throw new Error(`${profile.key}: ${week.state}`);
          expect(week.score.num * 100n % week.score.den).toBe(0n);
          expect(week.score.num >= week.score.den && week.score.num <= 5n * week.score.den).toBe(true);
          expect(week.kpis.map((k) => k.metric)).toEqual(profile.kpis?.map((k) => k.metric));
        }
      }),
    );
  });

  it('BR-45: leaving out any one entered metric blocks exactly the profiles whose KPIs are computed from it', () => {
    if (!scorecard) throw new Error('no scorecard');
    const full = completeWeek(scorecard, [5_000_000, 7_000_000, 900_000, 12_000], [[1_000_000, 4_000_000]]);
    const profiles = scorecard.component.profiles.filter((p) => p.kpis !== null);
    for (const key of Object.keys(full.actuals.values)) {
      const values = Object.fromEntries(Object.entries(full.actuals.values).filter(([k]) => k !== key));
      for (const profile of profiles) {
        const uses = profile.kpis?.some((k) => enteredFrom(scorecard, k.metric).includes(key)) ?? false;
        expect(weeklyScore(scorecard, profile.key, { ...full, actuals: { ...full.actuals, values } }).state).toBe(uses ? 'missing_actuals' : 'computed');
      }
    }
  });

  it('D8: a profile whose KPIs are still to be decided (the pod manager’s, today) has pending weeks', () => {
    if (!scorecard) throw new Error('no scorecard');
    for (const profile of scorecard.component.profiles.filter((p) => p.kpis === null))
      expect(weeklyScore(scorecard, profile.key, completeWeek(scorecard, [1], [])).state).toBe('pending');
  });

  it('PM-05: the published rating definition’s rule needs 8 finalised weeks and rounds half up once', () => {
    expect(definition.issues).toEqual([]);
    const rule = definition.value?.suggestion;
    if (!rule) throw new Error('no rule');
    const weeks = (n: number) => Array.from({ length: n }, (_, i) => ({ weekOn: addDays('2027-04-05' as IsoDate, 7 * i), finalised: true as const, score: fraction(5n, 2n) }));
    expect(suggestion(weeks(7), { from: '2027-04-01', to: '2027-09-30' }, rule)).toEqual({ basis: 'insufficient_weeks', weeks: 7 });
    expect(suggestion(weeks(8), { from: '2027-04-01', to: '2027-09-30' }, rule)).toEqual({ basis: 'weekly_scores', value: 3, mean: fraction(5n, 2n), weeks: 8 });
    expect(rule).toEqual({ minWeeks: 8, rounding: 'half_up_once' }); // CFG-031 and CFG-032, fixed by the schema in v1
  });
});
