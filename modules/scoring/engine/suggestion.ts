// The pods' suggested company rating (PM-05, D33, D74; 08 §5.6) and how team scales reach the company scale (D4, BR-46).
// The suggestion is the mean of the person's finalised weekly scores in the rating period, from at least the rating
// definition's minimum of weeks, rounded half up once. The mean stays exact; the one rounding gives a point on the
// 5-point company scale. The reviewer confirms it or enters another rating with a reason (PM-06): the reviewer decides.
import { COMPANY_SCALE_POINTS, type CompanyRatingDefinition, type Scale } from '@pms/contracts';
import { AppError } from '@pms/platform/errors';
import { isIsoDate } from '@pms/platform/time';
import { div, integer, roundHalfUp, sum, type Fraction } from './fraction.ts';

/**
 * One week of the person's weekly scorecard, from a weekly_scores programme only (PM-17). `weekOn` is the week's
 * Monday (08: `outcome.period_from`). A draft or a waived week is not finalised, so it doesn't count (PM-05).
 */
export type ScoredWeek =
  | { readonly weekOn: string; readonly finalised: true; readonly score: Fraction }
  | { readonly weekOn: string; readonly finalised: false };

/** The rating moment's period as IST dates, both included: H1 at mid-year, the performance year at the annual (CFG-008). */
export interface RatingPeriod {
  readonly from: string;
  readonly to: string;
}

/** CFG-031 and CFG-032, from the published company rating definition; there are no defaults in code (13 §4.2, item 10). */
export type SuggestionRule = CompanyRatingDefinition['suggestion'];

/** `basis` and `weeks` are what the rating's version stores beside the value (08 §3.9: `suggestion_basis`, `suggestion_weeks`). */
export type Suggestion =
  | { readonly basis: 'weekly_scores'; readonly value: number; readonly mean: Fraction; readonly weeks: number }
  | { readonly basis: 'insufficient_weeks'; readonly weeks: number };

function bug(reason: string): AppError {
  return new AppError('INTERNAL', { reason });
}

function isCompanyPoint(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= COMPANY_SCALE_POINTS;
}

function roundOnce(mean: Fraction, rounding: SuggestionRule['rounding']): bigint {
  switch (rounding) {
    case 'half_up_once':
      return roundHalfUp(mean);
  }
}

/** PM-05: counts finalised weeks whose Monday falls inside the period; below the minimum there is no suggestion. */
export function suggestion(weeks: readonly ScoredWeek[], period: RatingPeriod, rule: SuggestionRule): Suggestion {
  if (!isIsoDate(period.from) || !isIsoDate(period.to) || period.from > period.to) throw bug('scoring_rating_period');
  const counted = new Map<string, Fraction>();
  for (const week of weeks) {
    if (!isIsoDate(week.weekOn)) throw bug('scoring_week_on');
    if (!week.finalised || week.weekOn < period.from || week.weekOn > period.to) continue;
    if (counted.has(week.weekOn)) throw bug('scoring_duplicate_week');
    counted.set(week.weekOn, week.score);
  }
  if (counted.size < rule.minWeeks) return { basis: 'insufficient_weeks', weeks: counted.size };
  const mean = div(sum([...counted.values()]), integer(counted.size));
  const value = roundOnce(mean, rule.rounding);
  // Weekly scores run from 1.00 to 5.00, so their mean rounds onto the company scale (D4); anything else is a bug.
  if (value < 1n || value > BigInt(COMPANY_SCALE_POINTS)) throw bug('scoring_suggestion_off_company_scale');
  return { basis: 'weekly_scores', value: Number(value), mean, weeks: counted.size };
}

/**
 * PM-06, D33: does the reviewer's company rating differ from the suggestion, so that it needs a reason? Without a
 * suggestion there is nothing to differ from. BR-51 asks one reason for this and for a change from the previous
 * company rating together; that check, with its guardrail result, is the company rating's (08 §5.7).
 */
export function deviatesFromSuggestion(s: Suggestion, rating: number): boolean {
  if (!isCompanyPoint(rating)) throw new AppError('VALIDATION_FAILED', { details: { field: 'rating' } });
  return s.basis === 'weekly_scores' && rating !== s.value;
}

/**
 * D4, PM-04, BR-46: the company point a team scale's point is shown beside, such as Product's quarterly rating. It is
 * shown only: nothing is computed from it, and the reviewer decides. Undefined for a scale that isn't mapped.
 */
export function companyEquivalent(scale: Scale, value: number): number | undefined {
  const point = scale.points.find((p) => p.value === value);
  if (point === undefined) throw bug('scoring_value_off_scale');
  return point.companyEquivalent;
}
