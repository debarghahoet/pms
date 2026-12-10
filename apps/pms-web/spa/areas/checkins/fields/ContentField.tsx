// Pointers (2–3 single-line fields, the guidance under the first) or a text question (09 SCR-04, M-02).
import { TextArea, TextField } from '@pms/ui';
import type { ReactNode } from 'react';
import checkins from '../checkins.module.css';
import { EDITOR } from '../copy.ts';
import { type ContentQuestion, FIELD_IDS } from '../model.ts';
import { errorProps } from '../form.ts';
import styles from './fields.module.css';
import { type CheckinFieldsProps, length, replaceAt } from './types.ts';

export function ContentField({ question, values, onChange, errors }: CheckinFieldsProps & { question: ContentQuestion }): ReactNode {
  if (question.type === 'text') {
    const text = values.texts[question.id] ?? '';
    return (
      <TextArea
        id={FIELD_IDS.text(question.id)}
        label={question.label}
        description={EDITOR.count(length(text), question.maxChars)}
        value={text}
        onChange={(next) => onChange({ texts: { ...values.texts, [question.id]: next } })}
        {...errorProps(errors, FIELD_IDS.text(question.id))}
      />
    );
  }
  const pointers = values.pointers[question.id] ?? [];
  return (
    <fieldset className={styles.group}>
      {/* the part's own name (the step list, or "Part 1 of 3" on a phone) says what it is, so the legend is for assistive technology: it keeps a phone's part from scrolling */}
      <legend className={checkins.visuallyHidden}>{question.label}</legend>
      {pointers.map((pointer, index) => {
        const count = EDITOR.count(length(pointer), question.maxChars);
        return (
          <TextField
            // the fields are fixed in number and never reorder
            key={index}
            id={FIELD_IDS.pointer(question.id, index)}
            label={EDITOR.pointerLabel(index + 1, question.max, index >= question.min)}
            description={index === 0 ? `${EDITOR.pointerGuidance} ${count}` : count}
            value={pointer}
            onChange={(next) => onChange({ pointers: { ...values.pointers, [question.id]: replaceAt(pointers, index, next) } })}
            {...errorProps(errors, FIELD_IDS.pointer(question.id, index))}
          />
        );
      })}
    </fieldset>
  );
}
