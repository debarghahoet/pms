// Forms and question types (08 §4.2; CFG-047). Record content is the JSON of the answers keyed by question id.
import { z } from 'zod';
import { Key, Text } from './common.ts';

export const Question = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('date'), id: Key, label: Text(80), required: z.boolean(), defaultToday: z.boolean().default(true) }),
  z.strictObject({
    type: z.literal('pointers'), id: Key, label: Text(80), // "crisp pointers" (T5)
    min: z.int().min(0).max(5), max: z.int().min(1).max(10), maxChars: z.int().min(1).max(500), copyable: z.boolean().default(false),
  }),
  z.strictObject({ type: z.literal('text'), id: Key, label: Text(80), required: z.boolean(), maxChars: z.int().min(1).max(4000) }),
  z.strictObject({ type: z.literal('concern_flag'), id: Key, label: Text(80), noteMaxChars: z.int().min(1).max(300) }), // D30, PM-07
  z.strictObject({ type: z.literal('action_items'), id: Key, label: Text(80), carryForward: z.boolean(), maxItems: z.int().min(1).max(10) }),
  z.strictObject({ type: z.literal('rating'), id: Key, label: Text(80), scale: Key, required: z.boolean() }),
  z.strictObject({ type: z.literal('choice'), id: Key, label: Text(80), options: z.array(z.strictObject({ value: Key, label: Text(60) })).min(2) }),
  z.strictObject({ type: z.literal('links'), id: Key, label: Text(80), max: z.int().min(1).max(10) }), // https only (07 §11.4, D65)
  z.strictObject({ type: z.literal('anchored_3pt'), id: Key, label: Text(80), anchors: z.tuple([Text(300), Text(300), Text(300)]) }), // PA-1…PA-4
]);
export type Question = z.infer<typeof Question>;

export const Form = z.strictObject({
  key: Key,
  title: Text(80),
  questions: z.array(Question).min(1).max(20),
  helpKey: Key.optional(), // links to guide text
});
export type Form = z.infer<typeof Form>;

// The company rating form is fixed by the rating definition (ratingDefinition.ts), not by programmes (04 §3.4).
