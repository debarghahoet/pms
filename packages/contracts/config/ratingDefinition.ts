// The company rating definition (08 §4.8, D64's second kind), amended by 13:
// - the five labels moved to Company settings (CFG-021); definitions and anchors stay here (CFG-022, PM-03);
// - new: work-ethics expectations (CFG-023) and distribution k (CFG-131);
// - transition cycles (CFG-038) and guardrail dates (CFG-113) are no longer fixed to FY2026 and the 2026–27 dates,
//   which D79 made stale.
import { z } from 'zod';
import { GUARDRAIL_MODE } from '../enums.ts';
import { Text } from './common.ts';
import { COMPANY_SCALE_POINTS } from './fixed.ts';

/** CFG-009: a rating moment's period key, named by the calendar year the performance year starts in. */
export const RatingPeriodKey = z.string().regex(/^FY\d{4}(-H1)?$/);

export const CompanyRatingDefinition = z.strictObject({
  kind: z.literal('company_rating_definition'),
  schemaVersion: z.literal(1),
  scale: z.strictObject({
    points: z
      .array(
        z.strictObject({
          value: z.int().min(1).max(COMPANY_SCALE_POINTS),
          definition: Text(600), // CFG-022, HR's text approved by the HR sponsor (PM-03)
          anchors: z.array(Text(300)).min(2).max(6),
        }),
      )
      .length(COMPANY_SCALE_POINTS), // CFG-020
  }),
  workEthicsExpectations: Text(2000), // CFG-023 (04 §3.3, PM-09); the 2,000-character limit is a proposal
  form: z.strictObject({
    // CFG-026: 04 §3.4 fields 1–8, fixed order
    strengths: z.strictObject({ min: z.literal(1), max: z.literal(3), maxChars: z.int().min(1).max(300) }),
    growthAreas: z.strictObject({ min: z.literal(1), max: z.literal(3), maxChars: z.int().min(1).max(300) }),
    reasonMaxChars: z.int().min(1).max(600),
    workEthicsCheck: z.strictObject({ default: z.literal('meets'), noteMaxChars: z.int().min(1).max(300) }), // PM-09, D32
    evidenceLinksMax: z.int().min(1).max(10),
  }),
  suggestion: z.strictObject({
    minWeeks: z.literal(8), // CFG-031: 8 only in v1 (PM-05)
    rounding: z.literal('half_up_once'), // CFG-032, fixed (D33, D74)
  }),
  // CFG-113 (D14 (proposed)): warn or block, each from a date; the latest entry on or before a cycle's open applies.
  guardrailMode: z.array(z.strictObject({ from: z.iso.date(), mode: z.enum(GUARDRAIL_MODE) })).min(1),
  ratingReferenceDate: z.enum(['rating_window_open', 'period_end']), // CFG-034: still open (04 Handback e)
  transition: z.strictObject({ cycles: z.array(RatingPeriodKey).max(1) }), // CFG-038 (PM-14, D35, D79)
  releaseDates: z.literal('per_cycle'), // CFG-036: HR sets cycle.release_on (PM-13)
  distributionK: z.int().min(1).default(5), // CFG-131: the floor of 5 is checked in layer 3 (CFG_DISTRIBUTION_K_TOO_LOW)
});
export type CompanyRatingDefinition = z.infer<typeof CompanyRatingDefinition>;
