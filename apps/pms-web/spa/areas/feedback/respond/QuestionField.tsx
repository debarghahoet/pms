// One question of the response form: a rating from 1 to 5, or written text. Required questions say so to assistive
// technology; optional ones say so in their label, in words.
import type { WsQuestion } from '@pms/contracts/api';
import { Radio, RadioGroup, TextArea } from '@pms/ui';
import type { ReactNode } from 'react';
import { fieldError } from '../common/fields.ts';
import { FEEDBACK } from '../copy.ts';
import { fieldId, RATINGS } from './answers.ts';

export interface QuestionFieldProps {
  question: WsQuestion;
  rating: number | null;
  text: string;
  error: string | undefined;
  onRating: (rating: number) => void;
  onText: (text: string) => void;
}

export function QuestionField({ question, rating, text, error, onRating, onText }: QuestionFieldProps): ReactNode {
  const label = question.required ? question.text : FEEDBACK.respond.optionalLabel(question.text);
  return question.kind === 'rating' ? (
    <RadioGroup
      id={fieldId(question.id)}
      label={label}
      description={FEEDBACK.respond.ratingHelp}
      value={rating === null ? null : String(rating)}
      onChange={(value) => onRating(Number(value))}
      isRequired={question.required}
      {...fieldError(error)}
    >
      {RATINGS.map((option) => (
        <Radio key={option} value={String(option)}>
          {String(option)}
        </Radio>
      ))}
    </RadioGroup>
  ) : (
    <TextArea id={fieldId(question.id)} label={label} value={text} onChange={onText} isRequired={question.required} {...fieldError(error)} />
  );
}
