// The self review's fields, one component for a question and one for the grade the person suggests (each is a part of the stepped
// form): a text area for a written question, five ratings in a row for a rated one. Presentational: the values and what a change does come from the form's draft. A field says in words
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

export interface SelfQuestionProps {
  question: WsQuestion;
  texts: Readonly<Record<string, string>>;
  ratings: Readonly<Record<string, number | null>>;
  /** What the field is told, or undefined. */
  error: string | undefined;
  onText: (questionId: string, text: string) => void;
  onRating: (questionId: string, rating: number) => void;
}

/** One question: a text area for a written one, five ratings in a row for a rated one. */
export function SelfQuestion({ question, texts, ratings, error, onText, onRating }: SelfQuestionProps): ReactNode {
  const id = selfFieldId(question.id);
  const status = question.required ? REVIEWS.required : S.optional;
  return question.kind === 'text' ? (
    <TextArea
      id={id}
      label={question.text}
      description={`${status}. ${REVIEWS.charCount(charLength(texts[question.id] ?? ''), ANSWER_MAX)}`}
      value={texts[question.id] ?? ''}
      onChange={(value) => onText(question.id, value)}
      isRequired={question.required}
      {...fieldError(error)}
    />
  ) : (
    <RadioGroup
      id={id}
      label={question.text}
      description={question.required ? requiredHelp() : S.optional}
      layout="inline"
      value={ratings[question.id] === null || ratings[question.id] === undefined ? '' : String(ratings[question.id])}
      onChange={(value) => onRating(question.id, Number(value))}
      isRequired={question.required}
      {...fieldError(error)}
    >
      {RATINGS.map((rating) => (
        <Radio key={rating} value={String(rating)}>
          {REVIEWS.review.ratingOption(rating, REVIEWS.review.ratings[rating - 1] ?? '')}
        </Radio>
      ))}
    </RadioGroup>
  );
}

export interface SelfGradeProps {
  scale: readonly WsGrade[];
  grade: string | null;
  error: string | undefined;
  onGrade: (grade: string) => void;
}

/** The grade the person suggests: the last part of the form. */
export function SelfGrade({ scale, grade, error, onGrade }: SelfGradeProps): ReactNode {
  return <GradeChoice id={SELF_GRADE_ID} label={S.suggested} description={S.suggestedHelp} scale={scale} value={grade} onChange={onGrade} errorMessage={error} />;
}
