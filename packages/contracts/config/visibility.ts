// Visibility (08 §4.6; CFG-120 to CFG-124). Configuration can only narrow 06 §7.1's content ceiling (AZ-36).
import { z } from 'zod';

export const Audience = z.enum(['self', 'primary_manager', 'delegate', 'skip_level', 'department_head', 'assigned_reviewer']);
export type Audience = z.infer<typeof Audience>;

export const Visibility = z.strictObject({
  checkinContent: z.array(Audience).min(2).optional(), // CFG-120: must include self and primary_manager when present
  reviewContentBeforeRelease: z.array(Audience).optional(), // CFG-121
  reviewContentAfterRelease: z.array(Audience).optional(),
  weekly: z
    .strictObject({
      selfFrom: z.literal('week_finalised'), // CFG-122, fixed: targets, actuals, scores, comments, reasons
      departmentHeadBeforeFinalised: z.enum(['open', 'closed']), // CFG-123
    })
    .optional(),
  hrContent: z.literal('case_grant_only'), // CFG-124, D3 = b (D53): not configurable
});
export type Visibility = z.infer<typeof Visibility>;

export type ContentCeiling = Readonly<Record<'checkinContent' | 'reviewContentBeforeRelease' | 'reviewContentAfterRelease', readonly Audience[]>>;

/**
 * 06 §7.1's content ceiling for the record types a programme's visibility lists cover. The policy table
 * (packages/policy, WI-LL-09) is the authority; validation takes the ceiling as an input so the policy lane can
 * pass its own table, and this copy must match it.
 * - Check-in: self, primary manager, delegate, skip-level, department head; the assigned reviewer during a rating window (PM-17).
 * - Self review before release: self; the primary manager and reviewer after submit.
 * - After release: also the skip-level and department head. Delegates never see reviews (BR-35).
 */
export const CONTENT_CEILING: ContentCeiling = {
  checkinContent: ['self', 'primary_manager', 'delegate', 'skip_level', 'department_head', 'assigned_reviewer'],
  reviewContentBeforeRelease: ['self', 'primary_manager', 'assigned_reviewer'],
  reviewContentAfterRelease: ['self', 'primary_manager', 'assigned_reviewer', 'skip_level', 'department_head'],
};
