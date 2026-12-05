// D26's configuration (13 rows marked "new, from D26"). Objectives, key results and goals themselves are data,
// not configuration (13 §3.14); their record shapes come with T-043. What is configured:
//   CFG-053 objective period ............ fixed (fixed.ts: OBJECTIVE_PERIODS)
//   CFG-054 key results per team ........ Company settings (companySettings.ts: objectives.keyResultsPerTeam)
//   CFG-055 key-result period and link .. fixed (fixed.ts: KEY_RESULT_PERIOD)
//   CFG-056 to CFG-058 outcome goals .... this file, a programme field
//   CFG-059 link to a team key result ... fixed (fixed.ts: KEY_RESULT_LINK_MISSING)
//   CFG-127 raters per person, CFG-129 360 rounds: component.ts (FeedbackComponent)
import { z } from 'zod';
import { Key } from './common.ts';

/** Per-goal field limits (CFG-057). 300 characters each is a proposal; the range up to 600 is a proposal. */
const GoalFieldMaxChars = z.int().min(1).max(600).default(300);

export const Goals = z.strictObject({
  // CFG-056: outcome goals per person per quarter. Tech and Product 1–3 is a proposal (D26 says "a few");
  // the ranges (minimum 0–3, maximum from the minimum up to 5) are proposals.
  perPerson: z.strictObject({ min: z.int().min(0).max(3), max: z.int().min(1).max(5) }),
  // CFG-057: the problem, the value intended, and how we'll know (D26)
  fieldMaxChars: z
    .strictObject({ problem: GoalFieldMaxChars, intendedValue: GoalFieldMaxChars, howWeKnow: GoalFieldMaxChars })
    .prefault({}),
  // CFG-058: the anchored scale (2–5 points, each with its anchor as the descriptor) on which the manager judges
  // delivery, never by formula. A key into the programme's `scales`. 3 points is a proposal.
  deliveryScale: Key,
});
export type Goals = z.infer<typeof Goals>;
