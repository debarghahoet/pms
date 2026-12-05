import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Metric } from '@pms/contracts';
import { AppError } from '@pms/platform/errors';
import { fraction, fromMilli, integer } from './fraction.ts';
import { achievement, metricValue, winnerAds, type AdWeek, type CycleParameters } from './metrics.ts';

// The pods' metrics (CFG-172), as in config/programmes/perf-marketing-weekly.yaml. Synthetic values throughout.
const METRICS: Metric[] = [
  { kind: 'imported', key: 'ad_spend', label: 'Ad spend', unit: 'inr', direction: 'higher_is_better', range: { min: '0', max: '100000000' } },
  { kind: 'imported', key: 'revenue', label: 'Attributed revenue', unit: 'inr', direction: 'higher_is_better', range: { min: '0', max: '1000000000' } },
  { kind: 'ratio_of', key: 'roas', label: 'ROAS', numerator: 'revenue', denominator: 'ad_spend', direction: 'higher_is_better' },
  { kind: 'imported', key: 'ads_produced', label: 'Ads produced', unit: 'count', direction: 'higher_is_better', range: { min: '0', max: '500' } },
  {
    kind: 'winner_ads', key: 'winner_ads', label: 'Winner ads', direction: 'higher_is_better',
    roasCutoff: 'cycle_parameter:winner_roas_cutoff', minSpend: 'cycle_parameter:winner_min_spend',
  },
];

const inr = (rupees: number) => integer(rupees);
const ad = (spend: number, revenue: number): AdWeek => ({ spend: inr(spend), revenue: inr(revenue) });
const PARAMETERS: CycleParameters = { winner_roas_cutoff: fromMilli(2500), winner_min_spend: inr(5000) }; // ROAS 2.5, ₹5,000

function reasonOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (e) {
    return e instanceof AppError ? `${e.code}:${e.reason ?? ''}` : 'other';
  }
  return undefined;
}

describe('achievement (BR-40: actual ÷ target, higher is better)', () => {
  it('is exact: ₹4.6 lakh against ₹6.0 lakh is 23/30, not 0.77', () => {
    expect(achievement(inr(460_000), fromMilli(600_000_000))).toEqual(fraction(23n, 30n));
    expect(achievement(inr(0), inr(1))).toEqual(integer(0));
  });

  it('reads a count KPI in its own unit: 12 ads entered against a target stored as value_milli 10000 is 1.2', () => {
    expect(achievement(integer(12), fromMilli(10_000))).toEqual(fraction(6n, 5n));
  });

  it('treats a target at or below 0, or a negative actual, as a bug (CHECK value_milli > 0, ranges from 0)', () => {
    expect(reasonOf(() => achievement(inr(1), inr(0)))).toBe('INTERNAL:scoring_target_not_positive');
    expect(reasonOf(() => achievement(inr(-1), inr(1)))).toBe('INTERNAL:scoring_actual_negative');
  });
});

describe('metricValue: entered, ratio_of and winner_ads (CFG-172, M5, M6)', () => {
  it('reads an entered value, whatever its source (D10: entry or sheet upload)', () => {
    expect(metricValue('ad_spend', METRICS, { values: { ad_spend: inr(460_000) } }, {})).toEqual({ ok: true, value: inr(460_000) });
  });

  it('BR-45: an absent value is a blocker, never a zero', () => {
    expect(metricValue('ad_spend', METRICS, { values: {} }, {})).toEqual({ ok: false, blockers: [{ kind: 'actual', metric: 'ad_spend' }] });
  });

  it('ROAS = revenue ÷ spend, exactly, naming each missing input', () => {
    expect(metricValue('roas', METRICS, { values: { ad_spend: inr(460_000), revenue: inr(782_000) } }, {})).toEqual({ ok: true, value: fraction(17n, 10n) });
    expect(metricValue('roas', METRICS, { values: { ad_spend: inr(460_000) } }, {})).toEqual({ ok: false, blockers: [{ kind: 'actual', metric: 'revenue' }] });
    expect(metricValue('roas', METRICS, { values: {} }, {})).toEqual({
      ok: false,
      blockers: [{ kind: 'actual', metric: 'revenue' }, { kind: 'actual', metric: 'ad_spend' }],
    });
  });

  it('ROAS has no value in a week with no spend: it blocks rather than scoring 0 or infinity', () => {
    expect(metricValue('roas', METRICS, { values: { ad_spend: inr(0), revenue: inr(10_000) } }, {})).toEqual({
      ok: false,
      blockers: [{ kind: 'zero_denominator', metric: 'roas', denominator: 'ad_spend' }],
    });
  });

  it('BR-43, M6: winner ads needs the per-ad rows and both cycle parameters', () => {
    expect(metricValue('winner_ads', METRICS, { values: {}, ads: [ad(10_000, 30_000), ad(10_000, 20_000)] }, PARAMETERS)).toEqual({ ok: true, value: integer(1) });
    expect(metricValue('winner_ads', METRICS, { values: {}, ads: [] }, PARAMETERS)).toEqual({ ok: true, value: integer(0) });
    expect(metricValue('winner_ads', METRICS, { values: {} }, {})).toEqual({
      ok: false,
      blockers: [
        { kind: 'actual', metric: 'winner_ads' },
        { kind: 'parameter', parameter: 'winner_roas_cutoff' },
        { kind: 'parameter', parameter: 'winner_min_spend' },
      ],
    });
    expect(metricValue('winner_ads', METRICS, { values: {}, ads: [] }, { winner_min_spend: inr(0) })).toEqual({
      ok: false,
      blockers: [{ kind: 'parameter', parameter: 'winner_roas_cutoff' }],
    });
  });

  it('treats an unknown metric or a ratio that refers to itself as a bug', () => {
    expect(reasonOf(() => metricValue('nope', METRICS, { values: {} }, {}))).toBe('INTERNAL:scoring_unknown_metric');
    const looped: Metric[] = [
      { kind: 'ratio_of', key: 'a', label: 'A', numerator: 'b', denominator: 'b', direction: 'higher_is_better' },
      { kind: 'ratio_of', key: 'b', label: 'B', numerator: 'a', denominator: 'a', direction: 'higher_is_better' },
    ];
    expect(reasonOf(() => metricValue('a', looped, { values: {} }, {}))).toBe('INTERNAL:scoring_metric_cycle');
  });
});

describe('winnerAds (M6: ROAS at or above the cut-off and spend at or above the minimum)', () => {
  const cutoff = fromMilli(2500);
  it('includes both edges and excludes one rupee below either', () => {
    expect(winnerAds([ad(5000, 12_500)], cutoff, inr(5000))).toBe(1); // ROAS exactly 2.5, spend exactly the minimum
    expect(winnerAds([ad(5000, 12_499)], cutoff, inr(5000))).toBe(0);
    expect(winnerAds([ad(4999, 20_000)], cutoff, inr(5000))).toBe(0);
  });

  it('never counts an ad with no spend, even with a minimum spend of 0', () => {
    expect(winnerAds([ad(0, 0), ad(0, 5000)], cutoff, inr(0))).toBe(0);
    expect(winnerAds([ad(1, 3)], cutoff, inr(0))).toBe(1);
  });

  it('agrees with 08 §5.6’s milli-unit rule, revenue × 1000 ≥ cut-off × spend, for spending ads', () => {
    const milli = fc.integer({ min: 0, max: 10_000_000_000 });
    fc.assert(
      fc.property(fc.array(fc.tuple(milli, milli), { maxLength: 30 }), fc.integer({ min: 0, max: 20_000 }), milli, (rows, cutoffMilli, minSpendMilli) => {
        const expected = rows.filter(([s, r]) => s > 0 && s >= minSpendMilli && BigInt(r) * 1000n >= BigInt(cutoffMilli) * BigInt(s)).length;
        const ads = rows.map(([s, r]) => ({ spend: fromMilli(s), revenue: fromMilli(r) }));
        expect(winnerAds(ads, fromMilli(cutoffMilli), fromMilli(minSpendMilli))).toBe(expected);
      }),
    );
  });
});
