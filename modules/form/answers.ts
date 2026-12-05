// Answers against a form (08 §4.2, §7.4; CFG-047). The API's answers arrive by question id and type; record content
// stores them keyed by question id, the shape the seed writes (db/seed/checkins.ts): a date as its ISO string,
// pointers as strings, the concern flag as `{ raised, note? }`. Pure: no I/O.
//
// The wire schemas (@pms/contracts/api) bound every value by the largest any form allows; here the record's own form
// narrows them. A draft may be partial, so only a submission must be complete: required answers, the pointers'
// minimum, and a note with a raised concern. `rating` needs its scale, which no check-in form has yet: it fails closed.
import type { Answer } from '@pms/contracts/api';
import type { Form, Question } from '@pms/contracts/config';

/** One problem, as a field path from the request body (`answers.1.value`), the shape VALIDATION_FAILED sends. */
export interface AnswerIssue {
  readonly field: string;
  readonly code: AnswerIssueCode;
}
export type AnswerIssueCode =
  | 'unknown_question'
  | 'wrong_type'
  | 'unsupported_question'
  | 'required'
  | 'too_few'
  | 'too_many'
  | 'too_long'
  | 'empty'
  | 'note_required'
  | 'note_without_concern'
  | 'unknown_option';

/** `draft`: any subset, within bounds. `final`: a submission or an amend, complete. */
export type Completeness = 'draft' | 'final';

export type ActionItemsQuestion = Extract<Question, { type: 'action_items' }>;

/** The form's action-items question: items are kept as action_item rows, never as an answer. */
export function actionItemsQuestion(form: Form): ActionItemsQuestion | undefined {
  return form.questions.find((q): q is ActionItemsQuestion => q.type === 'action_items');
}

const blank = (s: string) => s.trim().length === 0;

function checkOne(q: Question, a: Answer, at: string, final: boolean, out: AnswerIssue[]): void {
  const issue = (code: AnswerIssueCode, field = `${at}.value`): void => {
    out.push({ field, code });
  };
  if (q.type === 'rating') return issue('unsupported_question', at);
  if (q.type !== a.type) return issue('wrong_type', `${at}.type`);
  switch (a.type) {
    case 'date':
    case 'anchored_3pt':
      return; // the wire schema bounds both fully
    case 'pointers': {
      if (q.type !== 'pointers') return;
      if (a.value.length > q.max) issue('too_many');
      a.value.forEach((p, i) => {
        if (p.length > q.maxChars) issue('too_long', `${at}.value.${i}`);
        else if (final && blank(p)) issue('empty', `${at}.value.${i}`);
      });
      if (final && a.value.length < q.min) issue('too_few');
      return;
    }
    case 'text':
      if (q.type !== 'text') return;
      if (a.value.length > q.maxChars) issue('too_long');
      else if (final && q.required && blank(a.value)) issue('required');
      return;
    case 'concern_flag': {
      if (q.type !== 'concern_flag') return;
      const note = a.note ?? '';
      if (note.length > q.noteMaxChars) return issue('too_long', `${at}.note`);
      if (final && a.value && blank(note)) issue('note_required', `${at}.note`);
      if (final && !a.value && !blank(note)) issue('note_without_concern', `${at}.note`);
      return;
    }
    case 'choice':
      if (q.type === 'choice' && !q.options.some((o) => o.value === a.value)) issue('unknown_option');
      return;
    case 'links':
      if (q.type === 'links' && a.value.length > q.max) issue('too_many');
      return;
  }
}

/**
 * The issues with `answers` for `form`, as field paths. Always: an unknown question, the wrong type, and each bound
 * of the form. When `final`: required questions answered (`date` and `text` with `required`), the pointers' minimum
 * and no empty pointer, and the concern note present exactly when a concern is raised (09 SCR-04).
 */
export function checkAnswers(form: Form, answers: readonly Answer[], completeness: Completeness): AnswerIssue[] {
  const final = completeness === 'final';
  const out: AnswerIssue[] = [];
  const byId = new Map(form.questions.map((q) => [q.id, q]));
  answers.forEach((a, i) => {
    const q = byId.get(a.questionId);
    if (!q) out.push({ field: `answers.${i}.questionId`, code: 'unknown_question' });
    else checkOne(q, a, `answers.${i}`, final, out);
  });
  if (final) {
    const answered = new Set(answers.map((a) => a.questionId));
    for (const q of form.questions) {
      if (answered.has(q.id)) continue;
      const required = (q.type === 'date' || q.type === 'text' || q.type === 'rating') && q.required;
      if (required) out.push({ field: 'answers', code: 'required' });
      else if (q.type === 'pointers' && q.min > 0) out.push({ field: 'answers', code: 'too_few' });
    }
  }
  return out;
}

/** A stored concern flag: `{ raised, note? }`, as the seed writes it. */
export interface StoredConcern {
  readonly raised: boolean;
  readonly note?: string;
}

/** Answers as stored content: each value under its question id. Check them first. */
export function storeAnswers(answers: readonly Answer[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const a of answers) {
    if (a.type === 'concern_flag') {
      const concern: StoredConcern = a.note === undefined || blank(a.note) ? { raised: a.value } : { raised: a.value, note: a.note };
      out[a.questionId] = concern;
    } else out[a.questionId] = a.value;
  }
  return out;
}

const isString = (v: unknown): v is string => typeof v === 'string';
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every(isString);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);

function readOne(q: Question, v: unknown): Answer | null {
  switch (q.type) {
    case 'date':
      return isString(v) ? { type: 'date', questionId: q.id, value: v } : null;
    case 'pointers':
      return isStrings(v) ? { type: 'pointers', questionId: q.id, value: v } : null;
    case 'text':
      return isString(v) ? { type: 'text', questionId: q.id, value: v } : null;
    case 'concern_flag': {
      if (typeof v !== 'object' || v === null || typeof (v as StoredConcern).raised !== 'boolean') return null;
      const { raised, note } = v as StoredConcern;
      if (note !== undefined && !isString(note)) return null;
      return note === undefined ? { type: 'concern_flag', questionId: q.id, value: raised } : { type: 'concern_flag', questionId: q.id, value: raised, note };
    }
    case 'choice':
      return isString(v) ? { type: 'choice', questionId: q.id, value: v } : null;
    case 'links':
      return isStrings(v) ? { type: 'links', questionId: q.id, value: v } : null;
    case 'anchored_3pt':
      return isInt(v) ? { type: 'anchored_3pt', questionId: q.id, value: v } : null;
    case 'rating':
      return isInt(v) ? { type: 'rating', questionId: q.id, value: v } : null;
    case 'action_items':
      return null;
  }
}

/**
 * Stored content back to answers, in the form's order; questions without a stored value are left out, as are keys
 * that name no answer question (the action items, an amend's note). `null` when a stored value has the wrong shape:
 * content is written only through `storeAnswers`, so that is a data fault for the caller to raise.
 */
export function readAnswers(form: Form, content: Readonly<Record<string, unknown>>): Answer[] | null {
  const out: Answer[] = [];
  for (const q of form.questions) {
    if (q.type === 'action_items' || !Object.hasOwn(content, q.id)) continue;
    const a = readOne(q, content[q.id]);
    if (a === null) return null;
    out.push(a);
  }
  return out;
}
