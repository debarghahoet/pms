// Shared building blocks (08 §4.1, amended by 13).
import { z } from 'zod';
import { ON_NOTICE } from './fixed.ts';

export const Key = z.string().regex(/^[a-z][a-z0-9_]{1,59}$/); // component, form, question ids
export const Text = (max: number) => z.string().trim().min(1).max(max);
export const Days = z.string().regex(/^\d{1,3}d$/); // '3d'

/** Days('3d') → 3. */
export function days(value: string): number {
  return Number.parseInt(value.slice(0, -1), 10);
}

// Window date rules, resolved against a cycle's period (calendar.ts here; cycle/engine/expand.ts at run time, 08 §5.2)
//   'period_start' | 'period_end' | 'last_working_day' | 'period_start+Nd' | 'period_end+Nd' | 'period_end-Nd'
//   | 'mon'…'sun' (weekly: that weekday of the cycle's week) | 'release_on'
export const DateRule = z
  .string()
  .regex(/^(period_start|period_end|last_working_day|release_on|mon|tue|wed|thu|fri|sat|sun)([+-]\d{1,3}d)?$/);

export const Window = z.strictObject({
  open: DateRule,
  due: DateRule,
  grace: Days.default('0d'), // CFG-061
  close: DateRule.optional(), // default: due + grace
});
export type Window = z.infer<typeof Window>;

export const Reminders = z.strictObject({
  // BR-31, NFR-04; CFG-063 to CFG-065. The programme owner may override offsets per cycle (D25).
  beforeDue: z.array(Days).max(3).default([]),
  overdue: z.array(Days).max(3).default([]),
  escalate: z.strictObject({ to: z.enum(['skip_level', 'hrbp']), after: Days }).nullable().default(null),
  digest: z.boolean().default(true),
});

// BR-20–BR-23, D6. 13 §2.3: CFG-080, CFG-081 and CFG-082 are company defaults in Company settings; a programme
// field overrides them only when present. So these fields are optional with no zod default: resolve.ts falls back.
export const Eligibility = z.strictObject({
  conversationFromDay: z.int().min(0).max(120).optional(), // CFG-081
  ratingTenureDaysMin: z.int().min(0).max(365).optional(), // CFG-080
  employmentTypes: z.array(z.enum(['employee', 'intern', 'contract'])).min(1), // CFG-083, programme only
  interns: z.enum(['conversation_only', 'exclude', 'include']).optional(), // CFG-082
  onNotice: z.literal(ON_NOTICE).default(ON_NOTICE), // CFG-084, fixed
});
export type Eligibility = z.infer<typeof Eligibility>;

export const Acknowledge = z.strictObject({
  // D15, D83, D87, D88; CFG-100 to CFG-104
  required: z.boolean().default(true),
  commentMaxChars: z.int().min(1).max(1000).default(1000),
  dueDays: z.int().min(1).max(30).default(7), // the programme owner may override per cycle (D25, CFG-102)
  notAcknowledgedAfterDays: z.int().min(1).max(60).default(14),
  reopenOnAmend: z.literal(true).default(true), // CFG-104, fixed
});

// Exact decimals, parsed to scaled integers for comparison (D74); never floats. 08 allowed 6 integer digits, but its
// own pod metric ranges go to 1,000,000,000 (INR), so 10 are allowed: 10^14 scaled units stay exact in a number.
export const Decimal = z.string().regex(/^\d{1,10}(\.\d{1,4})?$/);

/** Decimal('1.25') → 12500: an exact integer at 4 decimal places. */
export function decimalUnits(value: string): number {
  const [whole = '0', fraction = ''] = value.split('.');
  return Number.parseInt(whole, 10) * 10_000 + Number.parseInt(fraction.padEnd(4, '0'), 10);
}
