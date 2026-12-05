// The programme definition (08 §4.9), amended by 13 and the decisions of 4–5 Dec 2026:
// - no `calendar` block: the calendar is Company settings (D5; CFG-001 to CFG-003, CFG-007);
// - optional overrides of company defaults: `joinerMinDaysRemaining` (CFG-085) and `firstReview.day` (CFG-004);
// - `firstReview` (CFG-005), `conversationFrequency` (D4, CFG-044), `goals` (D26, CFG-056 to CFG-058),
//   `teamExamples` (CFG-024);
// - SOP text lives in the definition (D64, CFG-051), not in the app;
// - `outputs` carries the work-ethics export column (CFG-182) instead of a feature flag.
import { z } from 'zod';
import { Key, Text } from './common.ts';
import { Component } from './component.ts';
import { Form } from './form.ts';
import { Goals } from './goals.ts';
import { Guardrails } from './guardrail.ts';
import { BandMapping, Scale } from './scoring.ts';
import { Visibility } from './visibility.ts';
import { Reviewers } from './workflow.ts';
import { COMPANY_SCALE_POINTS } from './fixed.ts';

export const ProgrammeId = z.string().regex(/^[a-z][a-z0-9-]{2,59}$/); // 'tech-growth-checkins'

export const PopulationRule = z.strictObject({
  // CFG-040, D24: by department; a person matching any rule is in. Exceptions are operational (CFG-041).
  departments: z.array(Text(120)).min(1).optional(), // department names from the go-live load and managers' edits (D10), resolved to ids at load
  podMembers: z.literal(true).optional(), // D10: pods are created in the platform
  designationsIn: z.array(Text(120)).optional(),
  designationsNotIn: z.array(Text(120)).optional(),
  withoutScorecardProfile: z.literal(true).optional(), // D9
});

export const SopBlockKey = z.enum(['intro', 'local_practice', 'support_contact', 'training', 'faq']);

export const ProgrammeDefinition = z.strictObject({
  kind: z.literal('programme'),
  schemaVersion: z.literal(1),
  programme: ProgrammeId,
  title: Text(80),
  ownerRole: z.literal('programme_owner'), // the person is a role grant (06 §4, CFG-222)
  population: z.strictObject({
    rules: z.array(PopulationRule).min(1),
    exclusiveWith: z.array(ProgrammeId).default([]), // a person is in at most one team programme
  }),
  joinerMinDaysRemaining: z.int().min(0).max(31).optional(), // CFG-085: overrides the company default when present
  firstReview: z
    .strictObject({
      component: Key, // CFG-005: a conversation component (a check-in, or a 1:1 review); it carries no rating (PM-18)
      day: z.int().min(30).max(180).optional(), // CFG-004: overrides the company default when present
      dueDays: z.int().min(1).max(30).default(14), // CFG-005: opens on the day, due 14 days later (proposal)
    })
    .optional(),
  // CFG-044 (D4): the frequency reports measure each person against; null = not yet decided (not measured).
  // The allowed values are a proposal (CFG-044).
  conversationFrequency: z.enum(['weekly', 'monthly', 'quarterly']).nullable(),
  reviewers: Reviewers,
  forms: z.array(Form).min(1),
  scales: z.array(Scale).default([]),
  bands: z.array(BandMapping).default([]), // programme-level mappings (talent bands)
  components: z.array(Component).min(1),
  goals: Goals.optional(), // D26: absent = no outcome goals (the pods have KPIs)
  // CFG-024: a team's own examples per company level; they can't change the definitions. Up to 3 examples of
  // 300 characters per level is a proposal (CFG-024).
  teamExamples: z
    .array(z.strictObject({ level: z.int().min(1).max(COMPANY_SCALE_POINTS), examples: z.array(Text(300)).min(1).max(3) }))
    .default([]),
  visibility: Visibility,
  guardrails: Guardrails.optional(), // required when a company_rating component exists (layer 3)
  // CFG-051 (D64, BR-12): the SOP text itself. HR writes it and the team leads review it (D21 (proposed)).
  // 2,000 characters a block follows 09 §8.5; 08 said 8,000. Which applies is open (13 §4.4).
  sop: z.strictObject({ blocks: z.array(z.strictObject({ key: SopBlockKey, body: Text(2000) })).min(1) }),
  outputs: z
    .strictObject({
      modes: z.array(z.enum(['rpt08_company_rating', 'rpt08_weekly'])).default([]), // CFG-052
      workEthicsColumn: z.boolean().default(false), // CFG-182 (D45 (proposed)): replaces feature_flag.export_work_ethics_column
    })
    .prefault({}),
});
export type ProgrammeDefinition = z.infer<typeof ProgrammeDefinition>;

// schemaVersion 1 is the only version. An upcaster per later version lives next to this schema (07 §7.9).
