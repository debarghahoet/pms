// The default questions as a form: add, reword and remove, as a rating from 1 to 5 or as written text. Requests already
// sent keep the questions they were sent with.
import type { WsQuestionSet } from '@pms/contracts/api';
import { Button, type FormError, FormShell, InlineMessage, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { writeMessage } from '../../../shared/write.ts';
import { QUESTIONS_MAX } from '../common/limits.ts';
import text from '../common/text.module.css';
import { FEEDBACK } from '../copy.ts';
import { useSaveQuestions } from '../mutations.ts';
import { QuestionCard } from './QuestionCard.tsx';
import { fieldId, freshId, problemsOf, type Row } from './questions.ts';
import styles from './settings.module.css';

const MAX_NOTE_ID = 'feedback-settings-max';

export function QuestionsForm({ initial }: { initial: WsQuestionSet }): ReactNode {
  const [rows, setRows] = useState<Row[]>(() => initial.map((question) => ({ ...question, key: question.id })));
  const [errors, setErrors] = useState<FormError[]>([]);

  const save = useSaveQuestions(() => {
    toast.success(FEEDBACK.settings.saved, { description: FEEDBACK.settings.savedNext });
  });

  const validate = (): FormError[] => {
    const found = problemsOf(rows);
    setErrors(found);
    return found;
  };

  const message = writeMessage(save.error);
  const full = rows.length >= QUESTIONS_MAX;
  return (
    <FormShell
      variant="submit-only"
      errors={errors}
      validate={validate}
      onSubmit={() => save.mutateAsync(rows.map((row) => ({ id: row.id, kind: row.kind, required: row.required, text: row.text.trim() })))}
      submitLabel={FEEDBACK.settings.save}
      pendingLabel={FEEDBACK.settings.saving}
      hint={FEEDBACK.settings.hint}
    >
      {message ? (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      ) : null}
      {rows.map((row, index) => (
        <QuestionCard
          key={row.key}
          row={row}
          number={index + 1}
          removable={rows.length > 1}
          error={errors.find((error) => error.fieldId === fieldId(row.key))?.message}
          onChange={(patch) => setRows((list) => list.map((entry) => (entry.key === row.key ? { ...entry, ...patch } : entry)))}
          onRemove={() => setRows((list) => list.filter((entry) => entry.key !== row.key))}
        />
      ))}
      <div className={styles.addQuestion}>
        <Button {...(full ? { disabledReasonId: MAX_NOTE_ID } : {})} onPress={() => setRows((list) => [...list, { key: freshId(list), id: freshId(list), kind: 'text', text: '', required: false }])}>
          {FEEDBACK.settings.add}
        </Button>
        {full ? (
          <p className={text.muted} id={MAX_NOTE_ID}>
            {FEEDBACK.settings.maxReached}
          </p>
        ) : null}
      </div>
    </FormShell>
  );
}
