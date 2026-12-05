// Reviewers (08 §4.5). 08's `Calendar` block is gone: the calendar is in Company settings (13: CFG-001 to CFG-003,
// D5), there is no holiday calendar in v1 (CFG-007), and the joiner's minimum days is an optional programme
// override of the company default (CFG-085, programme.ts).
import { z } from 'zod';
import { Text } from './common.ts';

export const Reviewers = z.strictObject({
  // BR-36, AZ-73, AZ-79
  default: z.literal('primary_manager_at_open'), // CFG-050, fixed
  overrides: z
    .array(
      z.strictObject({
        // CFG-048: by designation; per-person lists are operational (reviewer_override, CFG-049)
        whenDesignationIn: z.array(Text(80)).min(1),
        reviewer: z.literal('override_list'),
      }),
    )
    .default([]),
  splitPeriod: z.literal('most_days_then_latest').default('most_days_then_latest'), // CFG-050, D13
});
