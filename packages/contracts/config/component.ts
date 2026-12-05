// Components (08 §4.4, amended by 13: CFG-129 360 rounds, CFG-132 talent k, CFG-171 manager entry).
import { z } from 'zod';
import { Acknowledge, DateRule, Eligibility, Key, Reminders, Text, Window } from './common.ts';
import { BandMapping, Metric, Profile } from './scoring.ts';
import { RATING_MOMENTS } from './fixed.ts';

const Base = {
  key: Key,
  label: Text(60),
  countsAsConversation: z.boolean().default(false), // CFG-045: counts towards the programme's conversationFrequency (D4)
  gate: z.enum(['G1', 'G2', 'G3', 'G4']), // CFG-042: HR switches components live by gate
};

export const CheckinComponent = z.strictObject({
  ...Base,
  type: z.literal('checkin'),
  cadence: z.enum(['monthly', 'on_demand']), // CFG-043
  window: Window.optional(), // absent for on_demand (Product optional check-ins)
  eligibility: Eligibility,
  actor: z.literal('reviewer_or_delegate'), // T11, BR-35: delegates act on check-ins only
  form: Key,
  reminders: Reminders.optional(),
  acknowledge: Acknowledge,
});

export const ReviewComponent = z.strictObject({
  ...Base,
  type: z.literal('review'),
  role: z.enum(['self', 'manager', 'one_on_one']), // CFG-046
  cadence: z.literal('quarterly'),
  window: Window,
  startsAfter: z.enum(['none', 'self_review_submitted_or_closed', 'release']).default('none'), // 09 Handback b: 1:1 after release
  form: Key,
  rating: z.strictObject({ scale: Key, outcome: z.literal('quarter_rating') }).optional(), // R9
  release: z
    .strictObject({
      mode: z.enum(['on_approval', 'common_date_at']), // CFG-035
      commonDateQuarters: z.array(z.enum(['Q1', 'Q2', 'Q3', 'Q4'])).default([]),
    })
    .optional(),
  eligibility: Eligibility,
  reminders: Reminders.optional(),
  acknowledge: Acknowledge.optional(),
});

// CFG-129 (D26): a 360 runs twice a year, one round before each rating moment, for every team.
// 08 ran a feedback component once per period with one window; each round now names its moment.
export const FeedbackRound = z.strictObject({
  moment: z.enum(RATING_MOMENTS),
  nominationWindow: Window, // resolved against the moment's period (H1 or the full year)
  window: Window,
});

export const FeedbackComponent = z.strictObject({
  ...Base,
  type: z.literal('feedback'),
  mode: z.enum(['anonymous', 'reviewer_visible']), // CFG-125, D54: fixed before open
  k: z.int().min(1).default(3), // CFG-126: the floor of 3 is checked in layer 3 (CFG_K_TOO_LOW)
  raters: z.strictObject({ min: z.int().min(2), max: z.int().max(6), recommended: z.int().optional() }), // CFG-127
  nominatedBy: z.literal('self'), // CFG-130
  approvedBy: z.literal('reviewer'),
  delegateMayBeRater: z.boolean().default(false), // CFG-128, D11 amendment
  scored: z.literal(false), // PM-10, BR-52
  form: Key,
  rounds: z.array(FeedbackRound).min(1),
});

export const KpiScorecardComponent = z.strictObject({
  ...Base,
  type: z.literal('kpi_scorecard'),
  cadence: z.literal('weekly'), // CFG-170
  weekStarts: z.literal('mon'), // CFG-170, D8 proposal
  // D10: the pod manager enters or confirms actuals in the app, so 08's actualsImport window is the entry window.
  windows: z.strictObject({ actualsEntry: Window, workEthics: Window, close: DateRule }),
  source: z.literal('manager_entry'), // CFG-171 (D10): 08's csv_import is gone; there is no data steward
  sheetUpload: z.boolean().default(true), // CFG-171 (proposal): an optional sheet upload by the same manager
  metrics: z.array(Metric).min(1), // CFG-172
  profiles: z.array(Profile).min(1), // CFG-173
  bands: z.array(BandMapping).min(1), // CFG-029
  workEthics: z.strictObject({ scale: Key }), // default and reason come from the scale (CFG-028)
  weeklyScore: z.strictObject({ stored: z.literal('exact_fraction'), displayDecimals: z.literal(2) }), // CFG-179, PM-16
  missingActuals: z.literal('block_finalisation'), // CFG-180, BR-45
  onCloseWithoutReview: z.enum(['leave_open', 'auto_finalise_flagged']).default('leave_open'), // CFG-181: the field, not a feature flag
  cycleParameters: z.array(z.enum(['winner_roas_cutoff', 'winner_min_spend', 'eligibility_min_spend'])).default([]), // CFG-177
  eligibility: Eligibility,
});

export const RatingMoment = z.strictObject({
  key: z.enum(RATING_MOMENTS),
  period: z.enum(['H1', 'full_year']), // CFG-008: fixed by the key (checked in layer 3)
  window: Window,
  before: z.array(Key).default([]), // the 360 that runs before this moment (D26, CFG-129)
});

export const CompanyRatingComponent = z.strictObject({
  ...Base,
  type: z.literal('company_rating'),
  moments: z.array(RatingMoment).min(1),
  suggestionSource: z.enum(['none', 'weekly_scores']), // CFG-030, PM-04, PM-05
  evidence: z.array(z.enum(['checkins', 'concern_flags', 'reviews', 'quarter_ratings', 'weekly_scores', 'feedback', 'links'])).min(1), // CFG-033
  departmentHeadReview: z.enum(['on', 'off', 'on_where_head_not_reviewer']), // CFG-037, PM-12
  eligibility: Eligibility,
  acknowledge: Acknowledge,
});

export const PotentialComponent = z.strictObject({
  ...Base,
  type: z.literal('potential_assessment'), // 05 §7, G4
  form: Key,
  bands: Key, // CFG-151
  performanceBands: Key, // CFG-152
  window: Window, // CFG-154
  eligibility: Eligibility, // CFG-153
  gridK: z.int().min(1).default(10), // CFG-132: the floor of 10 is checked in layer 3 (CFG_GRID_K_TOO_LOW)
});

export const Component = z.discriminatedUnion('type', [
  CheckinComponent,
  ReviewComponent,
  FeedbackComponent,
  KpiScorecardComponent,
  CompanyRatingComponent,
  PotentialComponent,
]);
export type Component = z.infer<typeof Component>;
