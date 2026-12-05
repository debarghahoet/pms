import type { Answer } from '@pms/contracts/api';
import { Form } from '@pms/contracts/config';
import { describe, expect, it } from 'vitest';
import { actionItemsQuestion, checkAnswers, readAnswers, storeAnswers } from './answers.ts';

// Tech's monthly check-in form, as config/programmes/tech-growth-checkins.yaml declares it.
const form = Form.parse({
  key: 'monthly_checkin_form',
  title: 'Monthly check-in',
  questions: [
    { type: 'date', id: 'conversation_date', label: 'Date of the conversation', required: true, defaultToday: true },
    { type: 'pointers', id: 'pointers', label: 'Pointers', min: 2, max: 3, maxChars: 280, copyable: true },
    { type: 'concern_flag', id: 'concern_flag', label: 'Is anything off track?', noteMaxChars: 200 },
    { type: 'action_items', id: 'action_items', label: 'Action items', carryForward: true, maxItems: 6 },
  ],
});

const complete: Answer[] = [
  { type: 'date', questionId: 'conversation_date', value: '2026-12-02' },
  { type: 'pointers', questionId: 'pointers', value: ['Delivered the planned work.', 'Keep pairing on the harder changes.'] },
  { type: 'concern_flag', questionId: 'concern_flag', value: false },
];

describe('checkAnswers', () => {
  it('accepts a complete submission, and a partial draft', () => {
    expect(checkAnswers(form, complete, 'final')).toEqual([]);
    expect(checkAnswers(form, [complete[1] as Answer], 'draft')).toEqual([]);
    expect(checkAnswers(form, [], 'draft')).toEqual([]);
  });

  it('requires the date and two pointers only on submission', () => {
    expect(checkAnswers(form, [], 'final')).toEqual([
      { field: 'answers', code: 'required' },
      { field: 'answers', code: 'too_few' },
    ]);
    const one: Answer = { type: 'pointers', questionId: 'pointers', value: ['Only one.'] };
    expect(checkAnswers(form, [one], 'draft')).toEqual([]);
    expect(checkAnswers(form, [complete[0] as Answer, one], 'final')).toEqual([{ field: 'answers.1.value', code: 'too_few' }]);
  });

  it("holds every value to the form's bounds, drafts included", () => {
    const long: Answer = { type: 'pointers', questionId: 'pointers', value: ['x'.repeat(281), 'ok', 'ok', 'ok'] };
    expect(checkAnswers(form, [long], 'draft')).toEqual([
      { field: 'answers.0.value', code: 'too_many' },
      { field: 'answers.0.value.0', code: 'too_long' },
    ]);
    const note: Answer = { type: 'concern_flag', questionId: 'concern_flag', value: true, note: 'x'.repeat(201) };
    expect(checkAnswers(form, [note], 'draft')).toEqual([{ field: 'answers.0.note', code: 'too_long' }]);
  });

  it('wants a note exactly when a concern is raised (09 SCR-04)', () => {
    const raised: Answer = { type: 'concern_flag', questionId: 'concern_flag', value: true };
    expect(checkAnswers(form, [raised], 'final')).toContainEqual({ field: 'answers.0.note', code: 'note_required' });
    const stray: Answer = { type: 'concern_flag', questionId: 'concern_flag', value: false, note: 'A note.' };
    expect(checkAnswers(form, [stray], 'final')).toContainEqual({ field: 'answers.0.note', code: 'note_without_concern' });
    expect(checkAnswers(form, [stray], 'draft')).toEqual([]);
  });

  it('refuses unknown questions, the wrong type, and the action items as an answer', () => {
    const answers: Answer[] = [
      { type: 'text', questionId: 'going_well', value: 'x' },
      { type: 'text', questionId: 'pointers', value: 'x' },
      { type: 'links', questionId: 'action_items', value: [] },
    ];
    expect(checkAnswers(form, answers, 'draft')).toEqual([
      { field: 'answers.0.questionId', code: 'unknown_question' },
      { field: 'answers.1.type', code: 'wrong_type' },
      { field: 'answers.2.type', code: 'wrong_type' },
    ]);
  });
});

describe('stored content', () => {
  it("round-trips answers through the seed's shape", () => {
    const raised: Answer = { type: 'concern_flag', questionId: 'concern_flag', value: true, note: 'Two deliverables slipped.' };
    const answers = [complete[0] as Answer, complete[1] as Answer, raised];
    const stored = storeAnswers(answers);
    expect(stored).toEqual({
      conversation_date: '2026-12-02',
      pointers: ['Delivered the planned work.', 'Keep pairing on the harder changes.'],
      concern_flag: { raised: true, note: 'Two deliverables slipped.' },
    });
    expect(readAnswers(form, stored)).toEqual(answers);
  });

  it("reads the seed's version and draft content, leaving the action items to the items", () => {
    const version = { conversation_date: '2026-11-27', pointers: ['a', 'b'], concern_flag: { raised: false }, action_items: ['id-1'] };
    expect(readAnswers(form, version)).toEqual([
      { type: 'date', questionId: 'conversation_date', value: '2026-11-27' },
      { type: 'pointers', questionId: 'pointers', value: ['a', 'b'] },
      { type: 'concern_flag', questionId: 'concern_flag', value: false },
    ]);
    expect(readAnswers(form, { conversation_date: '2026-11-27', pointers: ['a'] })).toHaveLength(2);
  });

  it('reports content of the wrong shape as null', () => {
    expect(readAnswers(form, { pointers: 'not a list' })).toBeNull();
    expect(readAnswers(form, { concern_flag: true })).toBeNull();
  });

  it("finds the form's action-items question", () => {
    expect(actionItemsQuestion(form)?.maxItems).toBe(6);
  });
});
