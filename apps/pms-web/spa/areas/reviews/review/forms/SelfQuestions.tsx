// The self review's fields: a text area for each written question, five ratings in a row for each rated one, and the grade
// the person suggests. Presentational: the values and what a change does come from the form's draft. A field says in words
// whether it is required or optional, and the length of what is typed.
import type { WsGrade, WsQuestion } from '@pms/contracts/api';
import { Radio, RadioGroup, TextArea } from '@pms/ui';
import type { ReactNode } from 'react';
import { fieldError, GradeChoice, requiredHelp } from '../../components/fields.tsx';
import { REVIEWS } from '../../copy.ts';
import { ANSWER_MAX, charLength } from '../../model.ts';
import { SELF_GRADE_ID, selfFieldId } from './selfChecks.ts';

const S = REVIEWS.review.self;
const RATINGS = [1, 2, 3, 4, 5] as const;

export interface SelfQuestionsProps {
  questions: readonly WsQuestion[];
  scale: readonly WsGrade[];
  texts: Readonly<Record<string, string>>;
  ratings: Readonly<Record<string, number | null>>;
  grade: string | null;
  /** What a field's id is told, or undefined. */
  errorOf: (fieldId: string) => string | undefined;
  onText: (questionId: string, text: string) => void;
  onRating: (questionId: string, rating: number) => void;
  onGrade: (grade: string) => void;
}

export function SelfQuestions({ questions, scale, texts, ratings, grade, errorOf, onText, onRating, onGrade }: SelfQuestionsProps): ReactNode {
  return (
    <>
      {questions.map((question) => {
        const id = selfFieldId(question.id);
        const status = question.required ? REVIEWS.required : S.optional;
        return question.kind === 'text' ? (
          <TextArea
            key={question.id}
            id={id}
            label={question.text}
            description={`${status}. ${REVIEWS.charCount(charLength(texts[question.id] ?? ''), ANSWER_MAX)}`}
            value={texts[question.id] ?? ''}
            onChange={(value) => onText(question.id, value)}
            isRequired={question.required}
            {...fieldError(errorOf(id))}
          />
        ) : (
          <RadioGroup
            key={question.id}
            id={id}
            label={question.text}
            description={question.required ? requiredHelp() : S.optional}
            layout="inline"
            value={ratings[question.id] === null || ratings[question.id] === undefined ? '' : String(ratings[question.id])}
            onChange={(value) => onRating(question.id, Number(value))}
            isRequired={question.required}
            {...fieldError(errorOf(id))}
          >
            {RATINGS.map((rating) => (
              <Radio key={rating} value={String(rating)}>
                {REVIEWS.review.ratingOption(rating, REVIEWS.review.ratings[rating - 1] ?? '')}
              </Radio>
            ))}
          </RadioGroup>
        );
      })}
      <GradeChoice id={SELF_GRADE_ID} label={S.suggested} description={S.suggestedHelp} scale={scale} value={grade} onChange={onGrade} errorMessage={errorOf(SELF_GRADE_ID)} />
    </>
  );
}
