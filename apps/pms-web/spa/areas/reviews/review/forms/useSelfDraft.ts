// The self review's draft: what is typed for each question, the ratings and the grade suggested, as the body the API takes.
// One hook, so the form's fields, its progress strip and its checks read the same values.
import type { WsAnswer, WsReviewDetail } from '@pms/contracts/api';
import { useMemo, useState } from 'react';
import { REVIEWS } from '../../copy.ts';
import { checkSelf, type FieldError, SELF_GRADE_ID, selfFieldId } from './selfChecks.ts';

export interface SelfDraft {
  readonly answers: WsAnswer[];
  readonly suggestedGrade: string | null;
}

export function useSelfDraft(detail: WsReviewDetail) {
  const { questions, gradeScale } = detail.cycle;
  const [texts, setTexts] = useState<Record<string, string>>(() => Object.fromEntries((detail.self?.answers ?? []).map((a) => [a.questionId, a.text ?? ''])));
  const [ratings, setRatings] = useState<Record<string, number | null>>(() => Object.fromEntries((detail.self?.answers ?? []).map((a) => [a.questionId, a.rating])));
  const [grade, setGrade] = useState<string | null>(detail.self?.suggestedGrade ?? null);

  const draft: SelfDraft = useMemo(
    () => ({
      answers: questions.map((q) => ({ questionId: q.id, rating: q.kind === 'rating' ? (ratings[q.id] ?? null) : null, text: q.kind === 'text' && (texts[q.id] ?? '').trim() !== '' ? (texts[q.id] ?? '') : null })),
      suggestedGrade: grade,
    }),
    [questions, texts, ratings, grade],
  );

  /** Where the person is: each question and the grade, done once answered. */
  const progress = [
    ...questions.map((q) => ({ id: selfFieldId(q.id), label: q.text, done: q.kind === 'rating' ? (ratings[q.id] ?? null) !== null : (texts[q.id] ?? '').trim() !== '' })),
    { id: SELF_GRADE_ID, label: REVIEWS.review.self.suggested, done: grade !== null },
  ];

  return {
    questions,
    scale: gradeScale,
    texts,
    ratings,
    grade,
    draft,
    progress,
    setText: (id: string, value: string) => setTexts((current) => ({ ...current, [id]: value })),
    setRating: (id: string, value: number) => setRatings((current) => ({ ...current, [id]: value })),
    setGrade,
    check: (): FieldError[] => checkSelf(questions, draft.answers, texts, grade),
  };
}
