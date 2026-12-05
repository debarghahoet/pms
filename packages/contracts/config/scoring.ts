// Scales, metrics and band mapping (08 §4.3; CFG-027 to CFG-029, CFG-172, CFG-173).
import { z } from 'zod';
import { Decimal, Key, Text } from './common.ts';
import { COMPANY_SCALE_POINTS } from './fixed.ts';

export const Scale = z.strictObject({
  key: Key,
  points: z
    .array(
      z.strictObject({
        value: z.int().min(1).max(9),
        label: Text(40),
        descriptor: Text(400), // the anchor for that point
        companyEquivalent: z.int().min(1).max(COMPANY_SCALE_POINTS).optional(), // D4: a team scale mapped onto the company scale, shown only (PM-04)
      }),
    )
    .min(2)
    .max(9),
  default: z.int().optional(), // CFG-028: work ethics 3 (M9)
  reasonRequiredIfChanged: z.boolean().default(false), // BR-47
});
export type Scale = z.infer<typeof Scale>;

export const BandInput = z.enum(['achievement', 'potential_sum', 'company_rating']);

export const BandMapping = z.strictObject({
  // BR-41: lower bounds inclusive, full coverage
  key: Key,
  input: BandInput,
  bands: z.array(z.strictObject({ from: Decimal, point: z.int().min(1).max(9) })).min(2),
  illustrative: z.boolean().default(false), // M8: the pods' bands are illustrative until D8
});
export type BandMapping = z.infer<typeof BandMapping>;

export const Metric = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('imported'), key: Key, label: Text(60), unit: z.enum(['inr', 'ratio', 'count']),
    direction: z.literal('higher_is_better'), range: z.strictObject({ min: Decimal, max: Decimal }),
  }),
  z.strictObject({
    kind: z.literal('ratio_of'), key: Key, label: Text(60), numerator: Key, denominator: Key, // ROAS = revenue ÷ spend
    direction: z.literal('higher_is_better'),
  }),
  z.strictObject({
    kind: z.literal('winner_ads'), key: Key, label: Text(60), direction: z.literal('higher_is_better'), // M6, computed in code
    roasCutoff: z.literal('cycle_parameter:winner_roas_cutoff'),
    minSpend: z.literal('cycle_parameter:winner_min_spend'),
  }),
]);
export type Metric = z.infer<typeof Metric>;

/**
 * The KPI key of the work-ethics rating (M7). 08 §5.6: if D8 weights work ethics, a profile lists
 * `{ metric: work_ethics, weight }` and its point is the pod manager's rating itself. So no metric may use the key
 * (CFG_RESERVED_KEY).
 */
export const WORK_ETHICS_KPI = 'work_ethics';

/** One KPI of a profile (CFG-173): a metric, its weight and its band mapping. */
export const ProfileKpi = z.strictObject({ metric: Key, weight: z.int().min(1).max(100), bands: Key });
export type ProfileKpi = z.infer<typeof ProfileKpi>;

/**
 * True for a profile's work-ethics entry (08 §5.6). Code that scores KPIs asks this rather than comparing the key:
 * TypeScript can't narrow on `metric === WORK_ETHICS_KPI`, because `'work_ethics' | string` is `string`. The guard
 * narrows the other branch to a metric KPI, now and once the work-ethics entry drops its band mapping.
 */
export function isWorkEthicsKpi(kpi: ProfileKpi): kpi is ProfileKpi & { metric: typeof WORK_ETHICS_KPI } {
  return kpi.metric === WORK_ETHICS_KPI;
}

export const Profile = z.strictObject({
  // PM-15, D36
  key: Key,
  label: Text(60),
  designationDefaults: z.array(Text(80)).default([]),
  kpis: z.array(ProfileKpi).min(1).nullable(), // null = TBD (D8)
  illustrative: z.boolean().default(false), // true until D8: publishing to production is refused (WI-LL-12)
});
export type Profile = z.infer<typeof Profile>;
