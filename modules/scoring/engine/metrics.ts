// Metric values and achievement (BR-40, BR-43, M5, M6; 08 §5.6). Every value is an exact fraction in its metric's own
// unit: rupees, a plain ratio or a count. Where a value came from doesn't matter here: the pod manager enters or confirms
// the week's actuals, or uploads a sheet instead (D10, CFG-171). Read `*_milli` columns with fromMilli and counts with
// integer, so that a target of 10 ads (value_milli 10000) and 12 ads entered compare as 10 and 12.
import type { Component, Metric } from '@pms/contracts';
import { AppError } from '@pms/platform/errors';
import { compare, div, integer, isZero, mul, type Fraction } from './fraction.ts';

export type KpiScorecard = Extract<Component, { type: 'kpi_scorecard' }>;
export type CycleParameterKey = KpiScorecard['cycleParameters'][number];

/** One ad's week, for winner ads (M6). */
export interface AdWeek {
  readonly spend: Fraction;
  readonly revenue: Fraction;
}

/** A person-week's actuals. An absent value has not been entered yet (BR-45). */
export interface WeekActuals {
  /** The `imported` metrics' values, by metric key. */
  readonly values: Readonly<Partial<Record<string, Fraction>>>;
  /** The per-ad rows winner ads is counted from; an empty list is a week without ads. */
  readonly ads?: readonly AdWeek[] | undefined;
}

/** The cycle's parameters (CFG-177) in their own units: the ROAS cut-off as a ratio, the minimum spend in rupees. */
export type CycleParameters = Readonly<Partial<Record<CycleParameterKey, Fraction>>>;

/** Why a metric has no value yet. */
export type MetricBlocker =
  | { readonly kind: 'actual'; readonly metric: string } // not entered (BR-45)
  | { readonly kind: 'zero_denominator'; readonly metric: string; readonly denominator: string } // ROAS in a week with no spend
  | { readonly kind: 'parameter'; readonly parameter: CycleParameterKey }; // not set by the programme owner (BR-43)

export type MetricValue = { readonly ok: true; readonly value: Fraction } | { readonly ok: false; readonly blockers: readonly MetricBlocker[] };

function bug(reason: string): AppError {
  return new AppError('INTERNAL', { reason });
}

/** 'cycle_parameter:winner_roas_cutoff' → 'winner_roas_cutoff': the definition names the parameter it reads. */
function parameterOf<K extends CycleParameterKey>(reference: `cycle_parameter:${K}`): K {
  return reference.slice('cycle_parameter:'.length) as K;
}

/**
 * M6: the ads whose ROAS is at or above the cut-off and whose spend is at or above the minimum, both this cycle's
 * parameters. ROAS ≥ cut-off is compared as revenue ≥ cut-off × spend. An ad with no spend has no ROAS, so it is never a
 * winner, even when the minimum spend is 0.
 */
export function winnerAds(ads: readonly AdWeek[], roasCutoff: Fraction, minSpend: Fraction): number {
  return ads.filter((ad) => ad.spend.num > 0n && compare(ad.spend, minSpend) >= 0 && compare(ad.revenue, mul(roasCutoff, ad.spend)) >= 0).length;
}

/** BR-40: achievement = actual ÷ target. Every v1 metric is higher-is-better; targets are above 0 (CHECK, CFG-176). */
export function achievement(actual: Fraction, target: Fraction): Fraction {
  if (target.num <= 0n) throw bug('scoring_target_not_positive');
  if (actual.num < 0n) throw bug('scoring_actual_negative');
  return div(actual, target);
}

/** A metric's value for the week: entered (`imported`), a ratio of two others (`ratio_of`), or counted (`winner_ads`). */
export function metricValue(key: string, metrics: readonly Metric[], actuals: WeekActuals, parameters: CycleParameters): MetricValue {
  return resolve(key, new Map(metrics.map((m) => [m.key, m])), actuals, parameters, []);
}

function resolve(key: string, metrics: ReadonlyMap<string, Metric>, actuals: WeekActuals, parameters: CycleParameters, path: readonly string[]): MetricValue {
  const metric = metrics.get(key);
  if (metric === undefined) throw bug('scoring_unknown_metric');
  if (path.includes(key)) throw bug('scoring_metric_cycle');
  switch (metric.kind) {
    case 'imported': {
      const value = actuals.values[key];
      return value === undefined ? { ok: false, blockers: [{ kind: 'actual', metric: key }] } : { ok: true, value };
    }
    case 'ratio_of': {
      const numerator = resolve(metric.numerator, metrics, actuals, parameters, [...path, key]);
      const denominator = resolve(metric.denominator, metrics, actuals, parameters, [...path, key]);
      if (!numerator.ok || !denominator.ok)
        return { ok: false, blockers: [...(numerator.ok ? [] : numerator.blockers), ...(denominator.ok ? [] : denominator.blockers)] };
      if (isZero(denominator.value)) return { ok: false, blockers: [{ kind: 'zero_denominator', metric: key, denominator: metric.denominator }] };
      return { ok: true, value: div(numerator.value, denominator.value) };
    }
    case 'winner_ads': {
      const [cutoffKey, minSpendKey] = [parameterOf(metric.roasCutoff), parameterOf(metric.minSpend)];
      const [ads, cutoff, minSpend] = [actuals.ads, parameters[cutoffKey], parameters[minSpendKey]];
      if (ads === undefined || cutoff === undefined || minSpend === undefined) {
        const blockers: MetricBlocker[] = [];
        if (ads === undefined) blockers.push({ kind: 'actual', metric: key });
        if (cutoff === undefined) blockers.push({ kind: 'parameter', parameter: cutoffKey });
        if (minSpend === undefined) blockers.push({ kind: 'parameter', parameter: minSpendKey });
        return { ok: false, blockers };
      }
      return { ok: true, value: integer(winnerAds(ads, cutoff, minSpend)) };
    }
  }
}
