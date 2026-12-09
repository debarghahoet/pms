// What the self review checks before it sends: each required question answered and no answer over its limit, and a grade
// suggested. Pure, so it is tested alone. A field id is the one its field carries, so the form's error summary can focus it.
import type { WsAnswer, WsQuestion } from '@pms/contracts/api';
import { REVIEWS } from '../../copy.ts';
import { ANSWER_MAX, charLength } from '../../model.ts';

const S = REVIEWS.review.self;

export interface FieldError {
  fieldId: string;
  message: string;
}

/** The id of a question's field. */
export const selfFieldId = (questionId: string): string => `self-${questionId}`;
export const SELF_GRADE_ID = 'self-grade';

export function checkSelf(questions: readonly WsQuestion[], answers: readonly WsAnswer[], texts: Readonly<Record<string, string>>, grade: string | null): FieldError[] {
  const found: FieldError[] = [];
  for (const question of questions) {
    const answer = answers.find((candidate) => candidate.questionId === question.id);
    if (question.required && (question.kind === 'rating' ? answer?.rating === null : answer?.text === null)) found.push({ fieldId: selfFieldId(question.id), message: S.required });
    if (charLength(texts[question.id] ?? '') > ANSWER_MAX) found.push({ fieldId: selfFieldId(question.id), message: REVIEWS.review.tooLong(ANSWER_MAX) });
  }
  if (grade === null) found.push({ fieldId: SELF_GRADE_ID, message: S.gradeRequired });
  return found;
}
