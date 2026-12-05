// Check-in rules (08 §5.4, §A4.10; 09 SCR-04, SCR-05), pure: the clock and the rows are arguments.
import type { ActionItemInput, AmendBody, Answer } from '@pms/contracts/api';
import type { Acknowledge, Form } from '@pms/contracts/config';
import type { ActionItemsQuestion } from '@pms/form';
import { AppError } from '@pms/platform/errors';
import { addDays, type IsoDate, type IsoInstant } from '@pms/platform/time';

/** A field path and code, as VALIDATION_FAILED sends them (`details.fields`). */
export interface Issue {
  readonly field: string;
  readonly code: string;
}

export function validationFailed(issues: readonly Issue[], reason: string): AppError {
  const fields = [...new Set(issues.map((i) => i.field))].slice(0, 20);
  return new AppError('VALIDATION_FAILED', { details: { fields }, reason: `${reason}:${issues[0]?.code ?? 'invalid'}` });
}

/**
 * Acknowledgement due days (D25, CFG-102; §A4.10): the cycle's `ack_due_days` setting (the latest the programme owner
 * set before the cycle opened, BR-10) when it holds a whole number from 1 to 30, else the pinned version's
 * `Acknowledge.dueDays`. The setting is stored as a bare JSON number (proposal: API-050 isn't built yet).
 */
export function ackDueDays(settingJson: string | null, acknowledge: ReturnType<typeof Acknowledge.parse>): number {
  if (settingJson !== null) {
    try {
      const v: unknown = JSON.parse(settingJson);
      if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 30) return v;
    } catch {
      // a malformed setting falls back to the definition, as an absent one does
    }
  }
  return acknowledge.dueDays;
}

/** `ack_due_on` for a version shared today (D88, D87). */
export const ackDueOn = (today: IsoDate, days: number): IsoDate => addDays(today, days);

/** A window takes writes from its opening to its close, inclusive (the assignment's `close_at` moves with extensions). */
export const windowOpen = (now: IsoInstant, openAt: IsoInstant, closeAt: IsoInstant): boolean => openAt <= now && now <= closeAt;

/**
 * The conversation's date (SCR-04): between the window's opening and today. On a submission, the form's date question
 * (its first `date` question) is the same date, so the content and `record_on` never disagree.
 */
export function recordOnIssues(form: Form, recordOn: IsoDate, answers: readonly Answer[], earliest: IsoDate | null, today: IsoDate, final: boolean): Issue[] {
  const out: Issue[] = [];
  if (recordOn > today || (earliest !== null && recordOn < earliest)) out.push({ field: 'recordOn', code: 'out_of_window' });
  const dateQuestion = form.questions.find((q) => q.type === 'date');
  if (final && dateQuestion) {
    const i = answers.findIndex((a) => a.questionId === dateQuestion.id);
    const answer = answers[i];
    if (answer?.type === 'date' && answer.value !== recordOn) out.push({ field: `answers.${i}.value`, code: 'not_record_on' });
  }
  return out;
}

/** One of the subject's open items from an earlier check-in, which this one keeps open, closes or drops (T5). */
export interface CarriedItem {
  readonly id: string;
}

export interface NewItem {
  readonly text: string;
  readonly owner: ActionItemInput['owner'];
  readonly dueOn: IsoDate | null;
}

/** B-04 statements 6 to 8: the three sets are disjoint, so each item's version moves once per statement. */
export interface ItemPlan {
  readonly done: readonly string[];
  readonly dropped: readonly string[];
  /** Carried and still open: statement 8 counts one more carry for each. */
  readonly keptOpen: readonly string[];
  readonly added: readonly NewItem[];
}

/**
 * The action items of a draft or a submission. An item with an `id` must be one of `carried`; only its `state` is read,
 * because an item's text never changes (§12.2). A new item starts `open`. The form's `maxItems` bounds the new items.
 * A carried item the body leaves out stays open (SCR-04's default, "Keep open"). A draft may still name an item that
 * has since closed: only a submission is held to the current list.
 */
export function planItems(inputs: readonly ActionItemInput[], carried: readonly CarriedItem[], q: ActionItemsQuestion | undefined, final: boolean): { plan: ItemPlan; issues: Issue[] } {
  const issues: Issue[] = [];
  const known = new Set(carried.map((c) => c.id));
  const done: string[] = [];
  const dropped: string[] = [];
  const added: NewItem[] = [];
  inputs.forEach((item, i) => {
    if (item.id !== undefined) {
      if (!known.has(item.id)) {
        if (final) issues.push({ field: `actionItems.${i}.id`, code: 'not_carried' });
        return;
      }
      if (item.state === 'done') done.push(item.id);
      else if (item.state === 'dropped') dropped.push(item.id);
      return;
    }
    if (item.state !== 'open') issues.push({ field: `actionItems.${i}.state`, code: 'new_item_not_open' });
    added.push({ text: item.text, owner: item.owner, dueOn: (item.dueOn ?? null) as IsoDate | null });
  });
  if (q === undefined && inputs.length > 0) issues.push({ field: 'actionItems', code: 'not_on_form' });
  if (q !== undefined && added.length > q.maxItems) issues.push({ field: 'actionItems', code: 'too_many' });
  const closed = new Set([...done, ...dropped]);
  return { plan: { done, dropped, keptOpen: carried.map((c) => c.id).filter((id) => !closed.has(id)), added }, issues };
}

/**
 * An amend (B-08) writes a new version of the answers; its action items stay as the version listed them (no B-04
 * statements 6 to 8 run again), so it may not add items or name others.
 */
export function amendItemIssues(inputs: readonly ActionItemInput[], listed: readonly string[]): Issue[] {
  const known = new Set(listed);
  const issues: Issue[] = [];
  inputs.forEach((item, i) => {
    if (item.id === undefined) issues.push({ field: `actionItems.${i}`, code: 'amend_adds_item' });
    else if (!known.has(item.id)) issues.push({ field: `actionItems.${i}.id`, code: 'not_listed' });
  });
  return issues;
}

/**
 * An amend's reason (08 §7.4, B-08): `other` needs a note (REASON_REQUIRED). `returned` follows a return for edit,
 * which check-ins don't have (API-021 is an outcome's).
 */
export function amendReasonError(body: Pick<AmendBody, 'reasonCode' | 'reasonNote'>): AppError | null {
  if (body.reasonCode === 'returned') return new AppError('VALIDATION_FAILED', { details: { fields: ['reasonCode'] }, reason: 'amend_reason_returned' });
  if (body.reasonCode === 'other' && (body.reasonNote ?? '').trim().length === 0) return new AppError('REASON_REQUIRED', { details: { fields: ['reasonNote'] }, reason: 'amend_reason_note' });
  return null;
}
