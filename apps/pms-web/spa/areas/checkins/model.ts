// The check-in's model (09 SCR-04, SCR-05; 08 §5.4, §7.4): which fields a form gives the editor, the values the
// editor keeps, the body each write sends, and the checks a submit runs before anything is sent (11 §11.10).
// Plain functions, no React: the pages render what these return.
import {
  AcknowledgeBody,
  type ActionItem,
  AmendBody,
  type Answer,
  type DraftBody,
  type RecordFull,
  type RecordView,
  type VisibleTo,
} from '@pms/contracts/api';
import type { Form, Question } from '@pms/contracts/config';
import type { ACTION_ITEM_OWNER, ACTION_ITEM_STATE } from '@pms/contracts/enums';
import type { z } from 'zod';
import { formatDate, isBusinessDate } from '../../format.ts';
import { MESSAGES, VISIBLE_TO } from './copy.ts';

type QuestionOf<T extends Question['type']> = Extract<Question, { type: T }>;
export type DateQuestion = QuestionOf<'date'>;
export type PointersQuestion = QuestionOf<'pointers'>;
export type TextQuestion = QuestionOf<'text'>;
export type ConcernQuestion = QuestionOf<'concern_flag'>;
export type ActionItemsQuestion = QuestionOf<'action_items'>;
export type ContentQuestion = PointersQuestion | TextQuestion;

export type ItemState = (typeof ACTION_ITEM_STATE)[number];
export type ItemOwner = (typeof ACTION_ITEM_OWNER)[number];

/**
 * What the editor shows for a form, in 09 SCR-04's order whatever the form's: the date held, the content questions
 * (pointers, text) in the form's order, the action items, then the concern (09 §10.3's tab order).
 */
export interface EditorModel {
  /** The date held is `recordOn`, and the form's date answer when it asks for one: one field, both written (08 §7.4). */
  readonly date: DateQuestion | null;
  readonly content: readonly ContentQuestion[];
  readonly actionItems: ActionItemsQuestion | null;
  readonly concern: ConcernQuestion | null;
}

/** A form the editor can't show in full. Never shown with a question left out, which the submit would then lack. */
export class UnsupportedFormError extends Error {
  override readonly name = 'UnsupportedFormError';
  constructor(readonly formKey: string, readonly questionType: string) {
    super(`The check-in editor can't show the ${questionType} question of form ${formKey}`);
  }
}

export function editorModel(form: Form): EditorModel {
  let date: DateQuestion | null = null;
  let actionItems: ActionItemsQuestion | null = null;
  let concern: ConcernQuestion | null = null;
  const content: ContentQuestion[] = [];
  for (const question of form.questions) {
    switch (question.type) {
      case 'pointers':
      case 'text':
        content.push(question);
        break;
      case 'date':
        if (date) throw new UnsupportedFormError(form.key, 'second date');
        date = question;
        break;
      case 'action_items':
        if (actionItems) throw new UnsupportedFormError(form.key, 'second action_items');
        actionItems = question;
        break;
      case 'concern_flag':
        if (concern) throw new UnsupportedFormError(form.key, 'second concern_flag');
        concern = question;
        break;
      default:
        throw new UnsupportedFormError(form.key, question.type);
    }
  }
  return { date, content, actionItems, concern };
}

// ---------------------------------------------------------------------------------------------------------------
// Values

/** An item from an earlier check-in (the draft's) or from this one (an amend's), closed, kept open or dropped (T5). */
export interface ExistingItem {
  readonly item: ActionItem;
  readonly state: ItemState;
}

/** A new item. `key` tells rows apart while they have no id; `dueOn` is the date input's value, '' when empty. */
export interface NewItem {
  readonly key: string;
  readonly text: string;
  readonly owner: ItemOwner;
  readonly dueOn: string;
}

export interface ConcernValue {
  readonly raised: boolean;
  /** Kept while "No" hides the field, so choosing "Yes" again brings it back (RadioGroup's reveal unmounts it). */
  readonly note: string;
}

export interface CheckinValues {
  /** The date input's value: `YYYY-MM-DD`, or '' while it's empty or incomplete. */
  readonly recordOn: string;
  /** Each pointers question's fields, by question id: at least `max` of them, blanks included. */
  readonly pointers: Readonly<Record<string, readonly string[]>>;
  readonly texts: Readonly<Record<string, string>>;
  readonly concern: ConcernValue;
  readonly existing: readonly ExistingItem[];
  readonly added: readonly NewItem[];
}

const NO_CONCERN: ConcernValue = { raised: false, note: '' };

function answerValues(model: EditorModel, answers: readonly Answer[]): Pick<CheckinValues, 'pointers' | 'texts' | 'concern'> {
  const byId = new Map(answers.map((answer) => [answer.questionId, answer]));
  const pointers: Record<string, readonly string[]> = {};
  const texts: Record<string, string> = {};
  for (const question of model.content) {
    const saved = byId.get(question.id);
    if (question.type === 'pointers') {
      const values = saved?.type === 'pointers' ? saved.value : [];
      pointers[question.id] = [...values, ...Array<string>(Math.max(0, question.max - values.length)).fill('')];
    } else {
      texts[question.id] = saved?.type === 'text' ? saved.value : '';
    }
  }
  const flag = model.concern ? byId.get(model.concern.id) : undefined;
  const concern = flag?.type === 'concern_flag' ? { raised: flag.value, note: flag.note ?? '' } : NO_CONCERN;
  return { pointers, texts, concern };
}

/**
 * The editor's values for a draft (09 SCR-04): the saved draft if there is one, else today's date, empty fields,
 * "No" for the concern and every carried item kept open.
 */
export function draftValues(model: EditorModel, record: RecordFull, today: string): CheckinValues {
  const saved = record.draft;
  const savedStates = new Map(saved?.actionItems.flatMap((item) => (item.id === undefined ? [] : [[item.id, item.state] as const])));
  return {
    recordOn: saved?.recordOn ?? (model.date?.defaultToday === false ? '' : today),
    ...answerValues(model, saved?.answers ?? []),
    existing: record.carriedActionItems.map((item) => ({ item, state: savedStates.get(item.id) ?? 'open' })),
    added: (saved?.actionItems ?? [])
      .filter((item) => item.id === undefined)
      .map((item, n) => ({ key: `saved-${n}`, text: item.text, owner: item.owner, dueOn: item.dueOn ?? '' })),
  };
}

/** The editor's values for an amend: the current version's (09 SCR-05 "Amend"). */
export function amendValues(model: EditorModel, record: RecordFull): CheckinValues {
  if (!record.current) throw new Error('amendValues: the record has no submitted version');
  return {
    recordOn: record.recordOn,
    ...answerValues(model, record.current.answers),
    existing: record.current.actionItems.map((item) => ({ item, state: item.state })),
    added: [],
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Bodies

type DraftInput = z.input<typeof DraftBody>;

/** Blank optionals are left out, never sent empty: the contract refuses an empty note or text (08 §7.4). */
export function contentBody(model: EditorModel, values: CheckinValues): DraftInput {
  const answers: Answer[] = [];
  if (model.date) answers.push({ type: 'date', questionId: model.date.id, value: values.recordOn });
  for (const question of model.content) {
    if (question.type === 'pointers') {
      const filled = (values.pointers[question.id] ?? []).map((p) => p.trim()).filter((p) => p !== '');
      answers.push({ type: 'pointers', questionId: question.id, value: filled });
    } else {
      answers.push({ type: 'text', questionId: question.id, value: (values.texts[question.id] ?? '').trim() });
    }
  }
  if (model.concern) {
    const note = values.concern.note.trim();
    answers.push({
      type: 'concern_flag',
      questionId: model.concern.id,
      value: values.concern.raised,
      ...(values.concern.raised && note !== '' ? { note } : {}),
    });
  }
  return {
    recordOn: values.recordOn,
    answers,
    actionItems: [
      ...values.existing.map(({ item, state }) => ({
        id: item.id,
        text: item.text,
        owner: item.owner,
        ...(item.dueOn ? { dueOn: item.dueOn } : {}),
        state,
      })),
      ...values.added
        .filter((item) => item.text.trim() !== '')
        .map((item) => ({
          text: item.text.trim(),
          owner: item.owner,
          ...(isBusinessDate(item.dueOn) ? { dueOn: item.dueOn } : {}),
          state: 'open' as const,
        })),
    ],
  };
}

export type AmendReason = Exclude<AmendBody['reasonCode'], 'returned'>;

export interface AmendReasonValue {
  readonly code: AmendReason | null;
  readonly note: string;
}

export function amendBody(model: EditorModel, values: CheckinValues, reason: AmendReasonValue): z.input<typeof AmendBody> {
  if (!reason.code) throw new Error('amendBody: no reason');
  const note = reason.note.trim();
  return { ...contentBody(model, values), reasonCode: reason.code, ...(note !== '' ? { reasonNote: note } : {}) };
}

// ---------------------------------------------------------------------------------------------------------------
// Checks before a submit (11 §11.10): synchronous, in the press's frame, with 09 §9.5's words.

/** Each field's DOM id, for its error and the summary's link to it (WCAG 3.3.1). */
export const FIELD_IDS = {
  date: 'checkin-date',
  pointer: (questionId: string, index: number) => `checkin-${questionId}-${index + 1}`,
  text: (questionId: string) => `checkin-${questionId}`,
  concernNote: (questionId: string) => `checkin-${questionId}-note`,
  added: (key: string) => `checkin-new-item-${key}`,
  reason: 'checkin-amend-reason',
  reasonNote: 'checkin-amend-reason-note',
  ackNote: 'checkin-ack-note',
} as const;

export interface FieldError {
  /** The field's DOM id (the kit's FormError, CMP-21). */
  readonly fieldId: string;
  readonly message: string;
}

/**
 * The longest new action item: 09 SCR-04's 200, which the screens hold to though the contract's ActionItemText takes
 * 300 (AG-00 queued the mismatch for the pack).
 */
export const ITEM_TEXT_MAX = 200;

/** An amend's reason note, as API-018 takes it (08 §7.4). */
export const REASON_NOTE_MAX = AmendBody.shape.reasonNote.unwrap().maxLength ?? 300;

/**
 * The acknowledgement note: the contract's ceiling, CFG-100's 1000. A programme may allow fewer (its component's
 * `acknowledge.commentMaxChars`), which RecordFull doesn't carry yet (AG-03); the API refuses a longer note.
 */
export const ACK_NOTE_MAX = AcknowledgeBody.shape.note.unwrap().maxLength ?? 1000;

/** Every problem, in the fields' order on the page. An empty list means the submit may go. */
export function validate(model: EditorModel, values: CheckinValues, today: string): FieldError[] {
  const errors: FieldError[] = [];
  if (!isBusinessDate(values.recordOn)) errors.push({ fieldId: FIELD_IDS.date, message: MESSAGES.dateMissing });
  else if (values.recordOn > today) errors.push({ fieldId: FIELD_IDS.date, message: MESSAGES.dateFuture });

  for (const question of model.content) {
    if (question.type === 'pointers') {
      const fields = values.pointers[question.id] ?? [];
      fields.forEach((pointer, index) => {
        if ([...pointer.trim()].length > question.maxChars) {
          errors.push({ fieldId: FIELD_IDS.pointer(question.id, index), message: MESSAGES.pointerLong(question.maxChars) });
        }
      });
      const filled = fields.filter((p) => p.trim() !== '').length;
      if (filled < question.min) {
        const blank = Math.max(0, fields.findIndex((p) => p.trim() === ''));
        errors.push({ fieldId: FIELD_IDS.pointer(question.id, blank), message: MESSAGES.pointersMin(question.min) });
      }
    } else {
      const text = (values.texts[question.id] ?? '').trim();
      if (question.required && text === '') errors.push({ fieldId: FIELD_IDS.text(question.id), message: MESSAGES.answerMissing });
      else if ([...text].length > question.maxChars) {
        errors.push({ fieldId: FIELD_IDS.text(question.id), message: MESSAGES.textLong(question.maxChars) });
      }
    }
  }

  for (const item of values.added) {
    if ([...item.text.trim()].length > ITEM_TEXT_MAX) errors.push({ fieldId: FIELD_IDS.added(item.key), message: MESSAGES.itemLong(ITEM_TEXT_MAX) });
  }

  if (model.concern && values.concern.raised) {
    const note = values.concern.note.trim();
    const field = FIELD_IDS.concernNote(model.concern.id);
    if (note === '') errors.push({ fieldId: field, message: MESSAGES.concernMissing });
    else if ([...note].length > model.concern.noteMaxChars) errors.push({ fieldId: field, message: MESSAGES.concernLong(model.concern.noteMaxChars) });
  }
  return errors;
}

/**
 * The amend's reason comes after the content, so its errors do too. "Another reason" needs its note (API-018's 422
 * REASON_REQUIRED, B-08).
 */
export function validateAmend(model: EditorModel, values: CheckinValues, reason: AmendReasonValue, today: string): FieldError[] {
  const errors = validate(model, values, today);
  const note = reason.note.trim();
  if (!reason.code) errors.push({ fieldId: FIELD_IDS.reason, message: MESSAGES.reasonMissing });
  else if (reason.code === 'other' && note === '') errors.push({ fieldId: FIELD_IDS.reasonNote, message: MESSAGES.reasonMissing });
  if ([...note].length > REASON_NOTE_MAX) errors.push({ fieldId: FIELD_IDS.reasonNote, message: MESSAGES.noteLong(REASON_NOTE_MAX) });
  return errors;
}

// ---------------------------------------------------------------------------------------------------------------
// Names

/** Who the viewer sees: "you" for themselves (09 §3.6), else the name. */
export function nameFor(person: { id: string; displayName: string }, viewerId: string): string {
  return person.id === viewerId ? VISIBLE_TO.you : person.displayName;
}

/** An item's owner: the employee, or the manager the check-in is recorded for (a delegate's is the delegator). */
export function ownerOf(owner: ItemOwner, record: Pick<RecordView, 'subject' | 'author' | 'onBehalfOf'>): { id: string; displayName: string } {
  return owner === 'self' ? record.subject : (record.onBehalfOf ?? record.author);
}

/** The owner's name as the viewer reads it: "you", or the name. */
export function ownerName(owner: ItemOwner, record: Pick<RecordView, 'subject' | 'author' | 'onBehalfOf'>, viewerId: string): string {
  return nameFor(ownerOf(owner, record), viewerId);
}

/** "a", "a and b", "a, b and c". */
function listOf(parts: readonly string[]): string {
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} ${VISIBLE_TO.and} ${parts[parts.length - 1]}`;
}

/** The named people who see a check-in, as one sentence ("Seen by you and Manager B (manager)."), or null when the API names none. */
export function seenByText(entries: z.output<typeof VisibleTo>, viewerId: string): string | null {
  const named = entries.map(({ relation, person, until, department }) =>
    person.id === viewerId ? VISIBLE_TO.you : VISIBLE_TO.relation[relation](person.displayName, until ? formatDate(until) : null, department?.name ?? null),
  );
  const you = named.filter((part) => part === VISIBLE_TO.you).slice(0, 1);
  const others = named.filter((part) => part !== VISIBLE_TO.you);
  const people = [...you, ...others];
  return people.length === 0 ? null : VISIBLE_TO.seenBy(listOf(people));
}

/**
 * 09 §3.6's "Visible to" line, as sentences: the API's named people (never worked out here, UX-02), the viewer
 * as "you" and first, then a check-in's fixed clauses. The record page draws it whole; the drawers draw `seenByText` alone.
 */
export function visibleToText(entries: z.output<typeof VisibleTo>, viewerId: string, subject: { id: string; displayName: string }): string {
  const seenBy = seenByText(entries, viewerId);
  return [...(seenBy === null ? [] : [seenBy]), ...VISIBLE_TO.checkin(nameFor(subject, viewerId))].join(' ');
}
