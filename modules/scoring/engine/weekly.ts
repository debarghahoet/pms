// The weekly score (BR-44, BR-45, BR-47, PM-15, PM-16, M7–M9; 08 §5.6): each KPI of the person's scorecard profile
// gets a band point from its achievement, and the points are weighted into one exact fraction from 1.00 to 5.00. It is
// a team score, not the company scale (04 §4.3), and it is never rounded here: it is stored as it is (D74, CFG-179).
import { COMPANY_SCALE_POINTS, type BandMapping, type Profile, type Scale } from '@pms/contracts';
import { AppError } from '@pms/platform/errors';
import { bandPoint } from './bands.ts';
import { fraction, type Fraction } from './fraction.ts';
import { achievement, metricValue, type CycleParameters, type KpiScorecard, type MetricBlocker, type WeekActuals } from './metrics.ts';

/**
 * Work ethics in the weekly score (M7). 08 §5.6: if D8 weights it, the profile lists `{ metric: work_ethics, weight }`
 * and its point is the pod manager's rating itself, with no band. The illustrative profiles leave it out.
 */
export const WORK_ETHICS_KPI = 'work_ethics';

/** A scorecard as published: the kpi_scorecard component and its programme's scales, for the work-ethics scale. */
export interface Scorecard {
  readonly component: KpiScorecard;
  readonly scales: readonly Scale[];
}

export interface WeekInputs {
  readonly actuals: WeekActuals;
  /** The person's targets for the cycle, by metric key, in each metric's own unit (CFG-175, CFG-176). */
  readonly targets: Readonly<Partial<Record<string, Fraction>>>;
  readonly parameters: CycleParameters;
  /** The pod manager's work-ethics rating. Absent on a draft they haven't changed: the scale's default applies (M9). */
  readonly workEthics?: number | undefined;
}

export type KpiScore =
  | {
      readonly source: 'metric';
      readonly metric: string;
      readonly weight: number;
      readonly actual: Fraction;
      readonly target: Fraction;
      readonly achievement: Fraction;
      readonly point: number;
    }
  | { readonly source: 'work_ethics'; readonly metric: typeof WORK_ETHICS_KPI; readonly weight: number; readonly point: number };

/** One entry of a profile's KPI list: a metric, its weight and its band mapping (CFG-173). */
export type ProfileKpi = NonNullable<Profile['kpis']>[number];

export type WeeklyBlocker =
  | MetricBlocker
  | { readonly kind: 'target'; readonly metric: string } // the pod manager hasn't set it (D10, CFG-176)
  | { readonly kind: 'work_ethics' } // no rating and no default
  | { readonly kind: 'profile_without_kpis'; readonly profile: string }; // D8 hasn't set this profile's KPIs

/**
 * `state` takes the values `score.state` stores (08 §3.10). Finalisation needs 'computed' (BR-45, B-13). Anything the
 * pod manager enters is 'missing_actuals' (a zero denominator included, since it needs a corrected entry or a waived
 * week), a target is 'missing_target', and what waits on someone else is 'pending': a cycle parameter the programme
 * owner sets (BR-43) or a profile D8 hasn't given KPIs.
 */
export type WeeklyScore =
  | { readonly state: 'computed'; readonly score: Fraction; readonly kpis: readonly KpiScore[] }
  | {
      readonly state: 'missing_actuals' | 'missing_target' | 'pending';
      readonly blockers: readonly WeeklyBlocker[];
      readonly kpis: readonly KpiScore[];
    };

function bug(reason: string): AppError {
  return new AppError('INTERNAL', { reason });
}

/** The 1.00–5.00 range (04 §4.3) is what lets the suggestion land on the company scale (D4); a point outside it is a bug. */
function weeklyPoint(point: number): number {
  if (!Number.isInteger(point) || point < 1 || point > COMPANY_SCALE_POINTS) throw bug('scoring_point_off_weekly_range');
  return point;
}

/** BR-44: Σ weight × point ÷ 100, with integer weights that sum to 100 (CFG-173), so the result is exact at 2 decimals. */
export function weightedScore(parts: readonly { readonly weight: number; readonly point: number }[]): Fraction {
  let weights = 0;
  let total = 0n;
  for (const { weight, point } of parts) {
    if (!Number.isInteger(weight) || weight < 1) throw bug('scoring_weight_not_positive');
    weights += weight;
    total += BigInt(weight) * BigInt(weeklyPoint(point));
  }
  if (weights !== 100) throw bug('scoring_weights_not_100');
  return fraction(total, 100n);
}

/**
 * BR-47 (M9, CFG-028): a rating on a scale with a default, such as weekly work ethics (default 3). Changing it from the
 * default needs a reason when the scale says so. Returns what the weekly version stores: the value and whether it changed.
 */
export function defaultedRating(scale: Scale, value: number, reason: string | undefined): { value: number; changed: boolean } {
  if (!scale.points.some((p) => p.value === value)) throw new AppError('VALIDATION_FAILED', { details: { field: scale.key } });
  const changed = scale.default !== undefined && value !== scale.default;
  if (changed && scale.reasonRequiredIfChanged && (reason ?? '').trim() === '')
    throw new AppError('REASON_REQUIRED', { details: { field: scale.key } });
  return { value, changed };
}

function kpiBands(component: KpiScorecard, key: string): BandMapping {
  const mapping = component.bands.find((b) => b.key === key);
  if (mapping === undefined || mapping.input !== 'achievement') throw bug('scoring_kpi_bands');
  return mapping;
}

function workEthicsPoint(scorecard: Scorecard, rating: number | undefined): number | undefined {
  const scale = scorecard.scales.find((s) => s.key === scorecard.component.workEthics.scale);
  if (scale === undefined) throw bug('scoring_work_ethics_scale');
  const value = rating ?? scale.default;
  if (value === undefined) return undefined;
  if (!scale.points.some((p) => p.value === value)) throw new AppError('VALIDATION_FAILED', { details: { field: scale.key } });
  return weeklyPoint(value);
}

/** One KPI of a profile for the week: its achievement and band point (BR-40, BR-41), or the work-ethics rating (M7). */
export function kpiScore(scorecard: Scorecard, kpi: ProfileKpi, week: WeekInputs): { ok: true; score: KpiScore } | { ok: false; blockers: WeeklyBlocker[] } {
  if (kpi.metric === WORK_ETHICS_KPI) {
    const point = workEthicsPoint(scorecard, week.workEthics);
    if (point === undefined) return { ok: false, blockers: [{ kind: 'work_ethics' }] };
    return { ok: true, score: { source: 'work_ethics', metric: WORK_ETHICS_KPI, weight: kpi.weight, point } };
  }
  const bands = kpiBands(scorecard.component, kpi.bands);
  const value = metricValue(kpi.metric, scorecard.component.metrics, week.actuals, week.parameters);
  const target = week.targets[kpi.metric];
  if (!value.ok || target === undefined) {
    const blockers: WeeklyBlocker[] = value.ok ? [] : [...value.blockers];
    if (target === undefined) blockers.push({ kind: 'target', metric: kpi.metric });
    return { ok: false, blockers };
  }
  const ratio = achievement(value.value, target);
  const point = weeklyPoint(bandPoint(ratio, bands));
  return { ok: true, score: { source: 'metric', metric: kpi.metric, weight: kpi.weight, actual: value.value, target, achievement: ratio, point } };
}

const ENTERED_BY_POD_MANAGER: ReadonlySet<WeeklyBlocker['kind']> = new Set(['actual', 'zero_denominator', 'work_ethics']);

/** One person-week's score from their profile (PM-15). Live for drafts; B-12 stores it (08 §5.6). */
export function weeklyScore(scorecard: Scorecard, profileKey: string, week: WeekInputs): WeeklyScore {
  const profile = scorecard.component.profiles.find((p) => p.key === profileKey);
  if (profile === undefined) throw bug('scoring_unknown_profile');
  if (profile.kpis === null) return { state: 'pending', blockers: [{ kind: 'profile_without_kpis', profile: profile.key }], kpis: [] };
  if (profile.kpis.reduce((total, k) => total + k.weight, 0) !== 100) throw bug('scoring_weights_not_100');

  const kpis: KpiScore[] = [];
  const blockers = new Map<string, WeeklyBlocker>(); // keyed, so a value two ratios share is listed once
  for (const kpi of profile.kpis) {
    const result = kpiScore(scorecard, kpi, week);
    if (result.ok) kpis.push(result.score);
    else for (const b of result.blockers) blockers.set(JSON.stringify(b), b);
  }

  if (blockers.size === 0) return { state: 'computed', score: weightedScore(kpis), kpis };
  const all = [...blockers.values()];
  const state = all.some((b) => ENTERED_BY_POD_MANAGER.has(b.kind)) ? 'missing_actuals' : all.some((b) => b.kind === 'target') ? 'missing_target' : 'pending';
  return { state, blockers: all, kpis };
}
