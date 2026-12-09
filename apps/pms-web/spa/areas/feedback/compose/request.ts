// A new request as the form holds it, as pure functions: who is asked, what is wrong, and what is sent. The drawer keeps
// the state and the words; this keeps the rules (as respond/answers.ts does for a response).
import { WS_FEEDBACK_MAX_REVIEWERS, type WsFeedbackCreate, type WsFeedbackRelationship } from '@pms/contracts/api';
import { isBusinessDate } from '../../../format.ts';
import type { PickedPerson } from '../../../shared/PersonPicker.tsx';
import { FEEDBACK } from '../copy.ts';

/** A reviewer's relationship when added: "self" is the checkbox's, the subject's own answer. */
export type AddableRelationship = Exclude<WsFeedbackRelationship, 'self'>;
export type Anonymity = WsFeedbackCreate['anonymity'];

export interface ChosenReviewer {
  person: PickedPerson;
  relationship: AddableRelationship;
}

/** What has been entered so far. */
export interface RequestDraft {
  subject: PickedPerson | null;
  reviewers: readonly ChosenReviewer[];
  /** Picked in the picker but not yet added. */
  candidate: PickedPerson | null;
  relationship: AddableRelationship;
  includeSelf: boolean;
  dueOn: string;
  anonymity: Anonymity;
}

export type RequestField = 'subject' | 'reviewers' | 'due' | 'pick';
export type RequestErrors = Partial<Record<RequestField, string | undefined>>;

/** A person chosen in the picker but not yet added still counts: sending adds them, so nothing typed is silently dropped. */
export const asked = (draft: Pick<RequestDraft, 'reviewers' | 'candidate' | 'relationship'>): ChosenReviewer[] =>
  draft.candidate === null ? [...draft.reviewers] : [...draft.reviewers, { person: draft.candidate, relationship: draft.relationship }];

/** How many reviewers will be asked: those chosen, and the subject's own answer when it is included. */
export const totalAsked = (draft: RequestDraft): number => asked(draft).length + (draft.includeSelf ? 1 : 0);

/** What stops the request being sent. */
export function problemsOf(draft: RequestDraft, today: string): RequestErrors {
  const found: RequestErrors = {};
  const total = totalAsked(draft);
  if (draft.subject === null) found.subject = FEEDBACK.newRequest.aboutRequired;
  if (total === 0) found.reviewers = FEEDBACK.newRequest.reviewersRequired;
  else if (total > WS_FEEDBACK_MAX_REVIEWERS) found.reviewers = FEEDBACK.newRequest.reviewersTooMany(WS_FEEDBACK_MAX_REVIEWERS);
  if (!isBusinessDate(draft.dueOn) || draft.dueOn < today) found.due = FEEDBACK.newRequest.dueInvalid;
  return found;
}

/** The request to send, or null while there is no subject. */
export function bodyOf(draft: RequestDraft): WsFeedbackCreate | null {
  const { subject } = draft;
  if (subject === null) return null;
  return {
    subjectId: subject.id,
    reviewers: [
      ...(draft.includeSelf ? [{ personId: subject.id, relationship: 'self' as const }] : []),
      ...asked(draft).map((chosen) => ({ personId: chosen.person.id, relationship: chosen.relationship })),
    ],
    dueOn: draft.dueOn,
    anonymity: draft.anonymity,
  };
}
