// Public interface of the scoring module (08 §2.1). Other code imports only this file.
// WI-LL-32: the pure scoring engine of 08 §5.6 (no I/O). Exact fractions (D74), band mapping (BR-41), metric values and
// achievement (BR-40, M6), the weekly score (BR-44, BR-45, PM-16) with work ethics (M7, M9, BR-47), and the pods'
// suggested company rating (PM-05, D33) on the 5-point company scale (D4, BR-46).
// Fractions are built and compared here; the arithmetic stays inside the engine. Display formatting is not exported:
// screens format in the SPA (09 §9.4), and the rounding mode of the 2 decimals they show is still open.
export { compare, fraction, fromDecimal, fromMilli, integer, type Fraction } from './engine/fraction.ts';
export { bandPoint } from './engine/bands.ts';
export {
  achievement,
  winnerAds,
  type AdWeek,
  type CycleParameterKey,
  type CycleParameters,
  type KpiScorecard,
  type MetricBlocker,
  type WeekActuals,
} from './engine/metrics.ts';
export {
  defaultedRating,
  kpiScore,
  weeklyScore,
  WORK_ETHICS_KPI,
  type KpiScore,
  type ProfileKpi,
  type Scorecard,
  type WeekInputs,
  type WeeklyBlocker,
  type WeeklyScore,
} from './engine/weekly.ts';
export {
  companyEquivalent,
  deviatesFromSuggestion,
  suggestion,
  type RatingPeriod,
  type ScoredWeek,
  type Suggestion,
  type SuggestionRule,
} from './engine/suggestion.ts';
