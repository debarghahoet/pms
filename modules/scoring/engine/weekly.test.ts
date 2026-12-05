import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { KpiScorecardComponent, Scale } from '@pms/contracts';
import { AppError } from '@pms/platform/errors';
import { displayFixed, fraction, fromDecimal, fromMilli, integer, mul, type Fraction } from './fraction.ts';
import type { WeekActuals } from './metrics.ts';
import { defaultedRating, kpiScore, weeklyScore, weightedScore, WORK_ETHICS_KPI, type Scorecard, type WeekInputs } from './weekly.ts';

// The pods' scorecard (config/programmes/perf-marketing-weekly.yaml), parsed by the contracts' own schema so that it
// has the merged types and defaults. `example_04` is 04 §5.1's placeholder profile with work ethics weighted in (M7):
// the published schema can't express that yet, so it lives only here.
const WEIGHTED_ETHICS = { key: 'example_04', label: 'Media buyer, 04 §5.1', kpis: [
  { metric: 'ad_spend', weight: 40, bands: 'achievement_points' },
  { metric: 'roas', weight: 40, bands: 'achievement_points' },
  { metric: WORK_ETHICS_KPI, weight: 20, bands: 'achievement_points' }, // the band is ignored: the rating is the point
] };

const component = KpiScorecardComponent.parse({
  key: 'kpi_scorecard', type: 'kpi_scorecard', label: 'Weekly scorecard', gate: 'G3', cadence: 'weekly', weekStarts: 'mon',
  windows: { actualsEntry: { open: 'period_end+1d', due: 'period_end+2d' }, workEthics: { open: 'period_end+1d', due: 'period_end+3d' }, close: 'period_end+4d' },
  source: 'manager_entry', sheetUpload: true,
  metrics: [
    { kind: 'imported', key: 'ad_spend', label: 'Ad spend', unit: 'inr', direction: 'higher_is_better', range: { min: '0', max: '100000000' } },
    { kind: 'imported', key: 'revenue', label: 'Attributed revenue', unit: 'inr', direction: 'higher_is_better', range: { min: '0', max: '1000000000' } },
    { kind: 'ratio_of', key: 'roas', label: 'ROAS', numerator: 'revenue', denominator: 'ad_spend', direction: 'higher_is_better' },
    { kind: 'imported', key: 'ads_produced', label: 'Ads produced', unit: 'count', direction: 'higher_is_better', range: { min: '0', max: '500' } },
    { kind: 'winner_ads', key: 'winner_ads', label: 'Winner ads', direction: 'higher_is_better', roasCutoff: 'cycle_parameter:winner_roas_cutoff', minSpend: 'cycle_parameter:winner_min_spend' },
  ],
  profiles: [
    { key: 'media_buyer', label: 'Media buyer', kpis: [{ metric: 'ad_spend', weight: 50, bands: 'achievement_points' }, { metric: 'roas', weight: 50, bands: 'achievement_points' }], illustrative: true },
    { key: 'ad_creator', label: 'Ad creator', kpis: [{ metric: 'ads_produced', weight: 50, bands: 'achievement_points' }, { metric: 'winner_ads', weight: 50, bands: 'achievement_points' }], illustrative: true },
    { key: 'pod_manager', label: 'Pod manager', kpis: null, illustrative: true },
    WEIGHTED_ETHICS,
  ],
  bands: [{ key: 'achievement_points', input: 'achievement', illustrative: true, bands: [
    { from: '0', point: 1 }, { from: '0.8', point: 2 }, { from: '1.0', point: 3 }, { from: '1.2', point: 4 }, { from: '1.5', point: 5 },
  ] }],
  workEthics: { scale: 'work_ethics' },
  weeklyScore: { stored: 'exact_fraction', displayDecimals: 2 },
  missingActuals: 'block_finalisation',
  cycleParameters: ['winner_roas_cutoff', 'winner_min_spend', 'eligibility_min_spend'],
  eligibility: { employmentTypes: ['employee', 'intern', 'contract'] },
});

const workEthics = Scale.parse({
  key: 'work_ethics', default: 3, reasonRequiredIfChanged: true,
  points: [1, 2, 3, 4, 5].map((value) => ({ value, label: String(value), descriptor: `Synthetic descriptor ${value}` })),
});
const SCORECARD: Scorecard = { component, scales: [workEthics] };

const lakh = (l: string) => mul(fromDecimal(l), integer(100_000)); // ₹ lakh → rupees, exactly
const TARGETS = { ad_spend: fromMilli(600_000_000), roas: fromMilli(2000), ads_produced: fromMilli(10_000), winner_ads: fromMilli(2000) }; // ₹6.0 lakh, 2.0, 10, 2
const PARAMETERS = { winner_roas_cutoff: fromMilli(2500), winner_min_spend: integer(5000) };

/** A media buyer's week from ₹ lakh of spend and a ROAS: revenue is spend × ROAS. */
function buyerWeek(spendLakh: string, roas: string, workEthicsRating?: number): WeekInputs {
  const spend = lakh(spendLakh);
  const revenue = mul(spend, fromDecimal(roas));
  return { actuals: { values: { ad_spend: spend, revenue } }, targets: TARGETS, parameters: PARAMETERS, workEthics: workEthicsRating };
}

function reasonOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof AppError ? `${e.code}:${e.reason ?? ''}` : 'other';
  }
  return undefined;
}

function scoreOf(result: ReturnType<typeof weeklyScore>): string {
  if (result.state !== 'computed') throw new Error(`not computed: ${result.state}`);
  return displayFixed(result.score, 2);
}

describe('weeklyScore: golden weeks from 04 §5.1 (spend 40%, ROAS 40%, work ethics 20%; M7, M8)', () => {
  it('week 6: 0.77 → 1 · 0.85 → 2 · ethics 3 by default = 1.80', () => {
    const week = weeklyScore(SCORECARD, 'example_04', buyerWeek('4.6', '1.7'));
    expect(scoreOf(week)).toBe('1.80');
    expect(week.kpis.map((k) => k.point)).toEqual([1, 2, 3]);
  });

  it('week 14: 0.92 → 2 · 0.90 → 2 · ethics 2 = 2.00', () => {
    expect(scoreOf(weeklyScore(SCORECARD, 'example_04', buyerWeek('5.5', '1.8', 2)))).toBe('2.00');
  });

  it('week 25: 1.52 → 5 · 1.55 → 5 · ethics 4 = 4.80', () => {
    const week = weeklyScore(SCORECARD, 'example_04', buyerWeek('9.1', '3.1', 4));
    expect(scoreOf(week)).toBe('4.80');
    expect(week.state === 'computed' && week.score).toEqual(fraction(24n, 5n));
  });
});

describe('kpiScore: one KPI of a profile (BR-40, BR-41, M7)', () => {
  const roas = { metric: 'roas', weight: 40, bands: 'achievement_points' };
  it('gives a KPI its exact actual, achievement and band point: week 25’s ROAS 3.1 against 2.0 is 1.55 → 5', () => {
    expect(kpiScore(SCORECARD, roas, buyerWeek('9.1', '3.1'))).toEqual({
      ok: true,
      score: { source: 'metric', metric: 'roas', weight: 40, actual: fraction(31n, 10n), target: integer(2), achievement: fraction(31n, 20n), point: 5 },
    });
  });

  it('names everything it is missing, the target included, and scores nothing', () => {
    expect(kpiScore(SCORECARD, roas, { actuals: { values: {} }, targets: {}, parameters: {} })).toEqual({
      ok: false,
      blockers: [{ kind: 'actual', metric: 'revenue' }, { kind: 'actual', metric: 'ad_spend' }, { kind: 'target', metric: 'roas' }],
    });
  });

  it('takes the pod manager’s work-ethics rating as the point of a work_ethics KPI', () => {
    const ethics = { metric: WORK_ETHICS_KPI, weight: 20, bands: 'achievement_points' };
    expect(kpiScore(SCORECARD, ethics, buyerWeek('6', '2', 4))).toEqual({ ok: true, score: { source: 'work_ethics', metric: 'work_ethics', weight: 20, point: 4 } });
  });
});

describe('weeklyScore with the published illustrative profiles (CFG-173, PM-15)', () => {
  it('media buyer, 50/50: ₹4.6 lakh (1) and ROAS 1.7 (2) = 1.50, with each KPI’s exact achievement', () => {
    const week = weeklyScore(SCORECARD, 'media_buyer', buyerWeek('4.6', '1.7'));
    expect(scoreOf(week)).toBe('1.50');
    expect(week.kpis).toEqual([
      { source: 'metric', metric: 'ad_spend', weight: 50, actual: integer(460_000), target: integer(600_000), achievement: fraction(23n, 30n), point: 1 },
      { source: 'metric', metric: 'roas', weight: 50, actual: fraction(17n, 10n), target: integer(2), achievement: fraction(17n, 20n), point: 2 },
    ]);
  });

  it('ad creator: 12 of 10 ads (4) and 3 winners of 2 (5) = 4.50; counts and milli-unit targets line up', () => {
    const ads = [[10_000, 30_000], [10_000, 25_000], [6000, 15_000], [4000, 40_000], [8000, 8000]].map(([s, r]) => ({ spend: integer(s ?? 0), revenue: integer(r ?? 0) }));
    const actuals: WeekActuals = { values: { ads_produced: integer(12) }, ads };
    expect(scoreOf(weeklyScore(SCORECARD, 'ad_creator', { actuals, targets: TARGETS, parameters: PARAMETERS }))).toBe('4.50');
  });

  it('leaves work ethics out of the score unless the profile weights it (08 §5.6)', () => {
    expect(scoreOf(weeklyScore(SCORECARD, 'media_buyer', buyerWeek('4.6', '1.7', 5)))).toBe('1.50');
    expect(scoreOf(weeklyScore(SCORECARD, 'example_04', buyerWeek('4.6', '1.7', 5)))).toBe('2.20');
  });
});

describe('weeklyScore blocks finalisation until it can compute (BR-45, BR-43, D8)', () => {
  it('BR-45: missing actuals are named, the week is missing_actuals, and nothing is scored as 0', () => {
    const week = weeklyScore(SCORECARD, 'media_buyer', { actuals: { values: {} }, targets: TARGETS, parameters: PARAMETERS });
    expect(week).toEqual({
      state: 'missing_actuals',
      blockers: [{ kind: 'actual', metric: 'ad_spend' }, { kind: 'actual', metric: 'revenue' }],
      kpis: [],
    });
  });

  it('a ROAS with no spend is missing_actuals: the entry needs correcting, or HR waives the week', () => {
    const week = weeklyScore(SCORECARD, 'media_buyer', { actuals: { values: { ad_spend: integer(0), revenue: integer(0) } }, targets: TARGETS, parameters: PARAMETERS });
    expect(week.state).toBe('missing_actuals');
    expect(week.state !== 'computed' && week.blockers).toEqual([{ kind: 'zero_denominator', metric: 'roas', denominator: 'ad_spend' }]);
    expect(week.kpis.map((k) => k.metric)).toEqual(['ad_spend']);
  });

  it('a missing target is missing_target; a missing actual outranks it', () => {
    const noTargets = { ...buyerWeek('6', '2'), targets: { ad_spend: TARGETS.ad_spend } };
    expect(weeklyScore(SCORECARD, 'media_buyer', noTargets)).toMatchObject({ state: 'missing_target', blockers: [{ kind: 'target', metric: 'roas' }] });
    const both = { ...noTargets, actuals: { values: { ad_spend: lakh('6') } } };
    expect(weeklyScore(SCORECARD, 'media_buyer', both).state).toBe('missing_actuals');
  });

  it('BR-43: a cycle parameter not yet set leaves the week pending', () => {
    const week = weeklyScore(SCORECARD, 'ad_creator', { actuals: { values: { ads_produced: integer(12) }, ads: [] }, targets: TARGETS, parameters: { winner_min_spend: integer(0) } });
    expect(week).toMatchObject({ state: 'pending', blockers: [{ kind: 'parameter', parameter: 'winner_roas_cutoff' }] });
  });

  it('D8: a profile without KPIs (the pod manager’s, for now) is pending, not scored', () => {
    expect(weeklyScore(SCORECARD, 'pod_manager', buyerWeek('6', '2'))).toEqual({ state: 'pending', blockers: [{ kind: 'profile_without_kpis', profile: 'pod_manager' }], kpis: [] });
  });
});

describe('work ethics in the weekly score (M7, M9, CFG-028)', () => {
  it('uses the scale’s default of 3 until the pod manager rates, and refuses a rating off the scale', () => {
    expect(scoreOf(weeklyScore(SCORECARD, 'example_04', buyerWeek('6', '2')))).toBe('3.00');
    expect(scoreOf(weeklyScore(SCORECARD, 'example_04', buyerWeek('6', '2', 1)))).toBe('2.60');
    expect(reasonOf(() => weeklyScore(SCORECARD, 'example_04', buyerWeek('6', '2', 6)))).toBe('VALIDATION_FAILED:');
  });

  it('blocks when there is neither a rating nor a default', () => {
    const noDefault = Scale.parse({ ...workEthics, default: undefined });
    const week = weeklyScore({ component, scales: [noDefault] }, 'example_04', buyerWeek('6', '2'));
    expect(week).toMatchObject({ state: 'missing_actuals', blockers: [{ kind: 'work_ethics' }] });
  });
});

describe('defaultedRating (BR-47: changing a defaulted value needs a reason)', () => {
  it('keeps the default without a reason, and records a change only with one', () => {
    expect(defaultedRating(workEthics, 3, undefined)).toEqual({ value: 3, changed: false });
    expect(defaultedRating(workEthics, 4, 'Covered a colleague’s campaigns during leave')).toEqual({ value: 4, changed: true });
    expect(reasonOf(() => defaultedRating(workEthics, 2, undefined))).toBe('REASON_REQUIRED:');
    expect(reasonOf(() => defaultedRating(workEthics, 2, '   '))).toBe('REASON_REQUIRED:');
  });

  it('refuses a value off the scale, and asks no reason where the scale does not require one', () => {
    expect(reasonOf(() => defaultedRating(workEthics, 6, 'x'))).toBe('VALIDATION_FAILED:');
    expect(defaultedRating(Scale.parse({ ...workEthics, reasonRequiredIfChanged: false }), 5, undefined)).toEqual({ value: 5, changed: true });
  });
});

describe('weightedScore and the weekly range (BR-44, PM-16, D4)', () => {
  const parts = fc
    .array(fc.integer({ min: 1, max: 5 }), { minLength: 1, maxLength: 6 })
    .chain((points) =>
      fc.array(fc.integer({ min: 1, max: 100 }), { minLength: points.length - 1, maxLength: points.length - 1 }).map((cuts) => {
        // Weights from cut points of 0..100, so they are integers ≥ 1 summing to 100.
        const edges = [0, ...[...new Set(cuts.map((c) => Math.min(c, 99)))].sort((a, b) => a - b), 100];
        return edges.slice(1).map((edge, i) => ({ weight: edge - (edges[i] ?? 0), point: points[i] ?? 1 })).filter((p) => p.weight > 0);
      }),
    );

  it('is Σ weight × point ÷ 100: from 1.00 to 5.00, exact at 2 decimals, whatever the order', () => {
    fc.assert(
      fc.property(parts, (p) => {
        const score = weightedScore(p);
        const cents = p.reduce((total, { weight, point }) => total + weight * point, 0);
        expect(score).toEqual(fraction(BigInt(cents), 100n));
        expect(cents >= 100 && cents <= 500).toBe(true);
        expect(fromDecimal(displayFixed(score, 2))).toEqual(score); // stored unrounded, and nothing lost at 2 decimals
        expect(weightedScore([...p].reverse())).toEqual(score);
      }),
    );
  });

  it('treats weights that do not sum to 100, or a point outside 1–5, as bugs', () => {
    expect(reasonOf(() => weightedScore([{ weight: 50, point: 3 }, { weight: 40, point: 3 }]))).toBe('INTERNAL:scoring_weights_not_100');
    expect(reasonOf(() => weightedScore([{ weight: 100, point: 7 }]))).toBe('INTERNAL:scoring_point_off_weekly_range');
    const wide = KpiScorecardComponent.parse({ ...component, bands: [{ ...component.bands[0], bands: [{ from: '0', point: 1 }, { from: '1.0', point: 7 }] }] });
    expect(reasonOf(() => weeklyScore({ component: wide, scales: [workEthics] }, 'media_buyer', buyerWeek('6', '2')))).toBe('INTERNAL:scoring_point_off_weekly_range');
    expect(reasonOf(() => weeklyScore(SCORECARD, 'nobody', buyerWeek('6', '2')))).toBe('INTERNAL:scoring_unknown_profile');
  });

  it('matches an integer reference for any media buyer’s week', () => {
    // Reference: a band point is 1 + the number of upper bands whose bound the achievement reaches, compared in integers.
    const bounds = [8000n, 10_000n, 12_000n, 15_000n]; // ten-thousandths
    const point = (num: bigint, den: bigint) => 1 + bounds.filter((b) => num * 10_000n >= b * den).length;
    const milli = (max: number) => fc.integer({ min: 1, max });
    fc.assert(
      fc.property(milli(100_000_000_000), fc.integer({ min: 0, max: 1_000_000_000_000 }), milli(100_000_000_000), milli(10_000), (spend, revenue, spendTarget, roasTarget) => {
        const week: WeekInputs = {
          actuals: { values: { ad_spend: fromMilli(spend), revenue: fromMilli(revenue) } },
          targets: { ad_spend: fromMilli(spendTarget), roas: fromMilli(roasTarget) },
          parameters: {},
        };
        // ROAS achievement = (revenue ÷ spend) ÷ (roasTarget ÷ 1000) = revenue × 1000 ÷ (spend × roasTarget)
        const cents = 50 * point(BigInt(spend), BigInt(spendTarget)) + 50 * point(BigInt(revenue) * 1000n, BigInt(spend) * BigInt(roasTarget));
        const result = weeklyScore(SCORECARD, 'media_buyer', week);
        expect(result.state === 'computed' && result.score).toEqual(fraction(BigInt(cents), 100n) satisfies Fraction);
      }),
    );
  });
});
