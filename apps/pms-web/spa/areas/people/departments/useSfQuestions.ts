// The state and the writes of the self feedback questions drawer (decision P10): which question is being edited, the add field, the confirm
// before a department goes back to the company's set, the confirm before a question is deleted, and the three writes with their toasts. The drawer's parts only draw.
import { PILOT_SF_QUESTION_MAX, type PilotSfQuestion } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { useState } from 'react';
import { PEOPLE } from '../copy.ts';
import { sfqMessage } from '../errors.ts';
import { type QuestionChange, useAddQuestion, useChangeQuestion, useSetMode } from '../mutations.ts';

/** Whose questions the drawer shows: a department, or the company (`id` null). */
export interface SfTarget {
  id: string | null;
  name: string;
}

const W = PEOPLE.departments.sfq;

/** What is wrong with a question's text, in words, or undefined. */
export const questionProblem = (text: string): string | undefined => (text === '' ? W.empty : text.length > PILOT_SF_QUESTION_MAX ? W.long(PILOT_SF_QUESTION_MAX) : undefined);

export function useSfQuestions(departmentId: string | null, departmentName: string) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [added, setAdded] = useState('');
  const [shown, setShown] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState<PilotSfQuestion | null>(null);

  const add = useAddQuestion(() => {
    toast.success(W.added);
    setAdded('');
    setShown(false);
  });
  const change = useChangeQuestion((vars: QuestionChange) => {
    setEditing(null);
    setRemoving(null);
    toast.success('text' in vars ? W.saved : 'move' in vars ? W.moved : W.removed);
  });
  const mode = useSetMode((vars) => {
    setConfirming(false);
    toast.success(vars.mode === 'own' ? W.nowOwn(departmentName) : W.nowCompany(departmentName));
  });
  const clear = (): void => {
    add.reset();
    change.reset();
    mode.reset();
  };

  return {
    editing,
    draft,
    added,
    shown,
    confirming,
    add,
    change,
    mode,
    busy: add.isPending || change.isPending || mode.isPending,
    // a refusal is said where the person is looking: in a confirm when one is open (behind its scrim the drawer's message is not seen), else in the drawer
    message: sfqMessage(add.error) ?? (removing === null ? sfqMessage(change.error) : null),
    confirmMessage: sfqMessage(mode.error),
    removeMessage: removing === null ? null : sfqMessage(change.error),
    removing,
    setConfirming: (open: boolean): void => {
      if (!open) mode.reset();
      setConfirming(open);
    },
    askRemove: (question: PilotSfQuestion): void => {
      clear();
      setRemoving(question);
    },
    cancelRemove: (): void => {
      change.reset();
      setRemoving(null);
    },
    confirmRemove: (): void => {
      if (removing !== null) change.mutate({ question: removing, archived: true });
    },
    setEditing,
    setAdded: (value: string): void => {
      setAdded(value);
      add.reset();
    },
    setDraft: (value: string): void => {
      setDraft(value);
      change.reset();
    },
    startEdit: (question: PilotSfQuestion): void => {
      clear();
      setDraft(question.text);
      setShown(false);
      setEditing(question.id);
    },
    saveEdit: (question: PilotSfQuestion): void => {
      const text = draft.trim();
      if (questionProblem(text) !== undefined) return setShown(true);
      if (text === question.text) return setEditing(null);
      clear();
      change.mutate({ question, text });
    },
    addNew: (): void => {
      const text = added.trim();
      setShown(true);
      if (questionProblem(text) !== undefined) return;
      clear();
      add.mutate({ departmentId, text });
    },
    run: (vars: QuestionChange): void => {
      clear();
      change.mutate(vars);
    },
    switchTo: (next: 'own' | 'company'): void => {
      if (departmentId === null) return;
      clear();
      if (next === 'own') mode.mutate({ departmentId, mode: 'own' });
      else setConfirming(true);
    },
    confirmCompany: (): void => {
      if (departmentId !== null) mode.mutate({ departmentId, mode: 'company' });
    },
  };
}
