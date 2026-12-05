// Guardrails (08 §4.7; CFG-110 to CFG-112). 08's `appliesBelow: z.literal(3)` is gone: the "meets" point is one
// constant, MEETS_POINT (CFG-025). The mode (warn or block) is company-wide and lives in the rating definition.
import { z } from 'zod';

export const ConcernSignal = z.discriminatedUnion('source', [
  z.strictObject({ source: z.literal('checkin_concern_flag'), n: z.int().min(1).max(6) }), // Tech, check-in programme: 2
  z.strictObject({ source: z.literal('released_quarter_rating'), atOrBelow: z.int().min(1), n: z.int().min(1) }), // Product: below standard, 1
  z.strictObject({ source: z.literal('suggestion_below'), threshold: z.int().min(2).max(5) }), // pods: suggestion < 3
]);

export const Guardrails = z.strictObject({
  noSurprises: z.strictObject({
    // BR-50, PM-08, D31
    signals: z.array(ConcernSignal).min(1),
    lookback: z.literal('rating_period'), // CFG-111, fixed
  }),
  deviation: z.strictObject({
    // BR-51, PM-06: a one-line reason, no threshold
    from: z.array(z.enum(['last_company_rating', 'suggestion'])).min(1), // CFG-112
  }),
});
