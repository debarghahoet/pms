// What a reviewer has typed, as pure functions: whether each question is answered, what is wrong, and what is sent.
import type { WsAnswer, WsQuestion } from '@pms/contracts/api';
import type { FormError } from '@pms/ui';
import { ANSWER_MAX } from '../common/limits.ts';
import { FEEDBACK } from '../copy.ts';

export const RATINGS = [1, 2, 3, 4, 5] as const;

/** A question's field id: the form's error summary and the outline both link to it. */
export const fieldId = (questionId: string): string => `q-${questionId}`;

/** What has been entered so far, by question id. */
export interface Draft {
  ratings: Readonly<Record<string, number | null>>;
  texts: Readonly<Record<string, string>>;
}

/** A draft from the answers already saved. */
export function draftOf(answers: readonly WsAnswer[]): Draft {
  return {
    ratings: Object.fromEntries(answers.map((answer) => [answer.questionId, answer.rating])),
    texts: Object.fromEntries(answers.map((answer) => [answer.questionId, answer.text ?? ''])),
  };
}

export function isAnswered(question: WsQuestion, draft: Draft): boolean {
  return question.kind === 'rating' ? (draft.ratings[question.id] ?? null) !== null : (draft.texts[question.id] ?? '').trim() !== '';
}

/** What stops the answers being sent: a required question left empty, or text over the limit. */
export function problemsOf(questions: readonly WsQuestion[], draft: Draft): FormError[] {
  const found: FormError[] = [];
  for (const question of questions) {
    if (question.kind === 'rating') {
      if (question.required && !isAnswered(question, draft)) found.push({ fieldId: fieldId(question.id), message: FEEDBACK.respond.ratingRequired });
    } else {
      const text = (draft.texts[question.id] ?? '').trim();
      if (question.required && text === '') found.push({ fieldId: fieldId(question.id), message: FEEDBACK.respond.textRequired });
      else if (text.length > ANSWER_MAX) found.push({ fieldId: fieldId(question.id), message: FEEDBACK.respond.textTooLong });
    }
  }
  return found;
}

/** The answers to send: only the questions that were answered, text trimmed. */
export function answersOf(questions: readonly WsQuestion[], draft: Draft): WsAnswer[] {
  return questions.flatMap((question): WsAnswer[] => {
    if (question.kind === 'rating') {
      const rating = draft.ratings[question.id] ?? null;
      return rating === null ? [] : [{ questionId: question.id, rating, text: null }];
    }
    const text = (draft.texts[question.id] ?? '').trim();
    return text === '' ? [] : [{ questionId: question.id, rating: null, text }];
  });
}
