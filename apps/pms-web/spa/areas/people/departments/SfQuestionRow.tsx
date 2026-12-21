// One question of a set, in the drawer's list: its number, its text and a menu (Edit, Move up, Move down, Delete), or the field it is edited in.
import type { PilotSfQuestion } from '@pms/contracts/api';
import { Button, Menu, TextField } from '@pms/ui';
import type { ReactNode } from 'react';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { PEOPLE } from '../copy.ts';
import type { QuestionChange } from '../mutations.ts';
import styles from './sfQuestions.module.css';
import { questionProblem } from './useSfQuestions.ts';

const W = PEOPLE.departments.sfq;

export interface SfQuestionRowProps {
  question: PilotSfQuestion;
  /** From 1. */
  number: number;
  /** How many questions the set holds. */
  count: number;
  /** Own questions can be changed; the company's, shown for a department that uses it, are only read. */
  editable: boolean;
  viewOnly: boolean;
  /** This question is being edited: the field, with `draft`. */
  editing: boolean;
  draft: string;
  showProblems: boolean;
  isSaving: boolean;
  onDraft: (value: string) => void;
  onEdit: () => void;
  onSave: () => void;
  onCancel: () => void;
  onChange: (change: QuestionChange) => void;
  /** Delete was chosen: the drawer asks before it deletes. */
  onRemove: (question: PilotSfQuestion) => void;
}

export function SfQuestionRow({ question, number, count, editable, viewOnly, editing, draft, showProblems, isSaving, onDraft, onEdit, onSave, onCancel, onChange, onRemove }: SfQuestionRowProps): ReactNode {
  const problem = showProblems ? questionProblem(draft.trim()) : undefined;
  const reason = (own: string | undefined): { disabledReason: string } | Record<never, never> => (viewOnly ? { disabledReason: W.viewOnly } : own === undefined ? {} : { disabledReason: own });
  return (
    <li className={styles.row}>
      <span className={styles.number}>{W.number(number)}</span>
      {editing ? (
        <div className={styles.edit}>
          <TextField label={W.editLabel} value={draft} onChange={onDraft} isRequired autoFocus {...(problem === undefined ? {} : { errorMessage: problem })} />
          <div className={styles.buttons}>
            <Button size="sm" variant="primary" {...viewOnlyProps(viewOnly)} isPending={isSaving} pendingLabel={W.saving} onPress={onSave}>
              {W.save}
            </Button>
            <Button size="sm" onPress={onCancel}>
              {W.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <span className={styles.text}>{question.text}</span>
          {editable ? (
            <Menu
              kind="more"
              label={W.more(number, question.text)}
              items={[
                { id: 'edit', label: W.edit, ...reason(undefined) },
                { id: 'up', label: W.moveUp, ...reason(number === 1 ? W.first : undefined) },
                { id: 'down', label: W.moveDown, ...reason(number === count ? W.last : undefined) },
                { id: 'delete', label: W.remove, tone: 'danger', ...reason(count === 1 ? W.onlyOne : undefined) },
              ]}
              onAction={(id) => {
                if (id === 'edit') onEdit();
                else if (id === 'up' || id === 'down') onChange({ question, move: id });
                else if (id === 'delete') onRemove(question);
              }}
            />
          ) : (
            <span />
          )}
        </>
      )}
    </li>
  );
}
