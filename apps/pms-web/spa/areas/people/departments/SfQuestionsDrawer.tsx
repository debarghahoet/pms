// The self feedback questions of one department, or the company's (pilot, decision P10): a drawer an admin opens from the departments table.
// A department uses the company's questions or its own; with its own, each question can be edited, moved or deleted and one added at the end.
// With the company's, the list is only read here. Going back to the company's deletes the department's own, so it asks first.
import { PILOT_SF_QUESTION_MAX, PILOT_SF_QUESTIONS_MAX, type PilotSfQuestion, type PilotSfQuestionSets } from '@pms/contracts/api';
import { Button, Dialog, Drawer, InlineMessage, Menu, SegmentedControl, SkeletonBar, TextField, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { writeMessage } from '../../../shared/write.ts';
import { PEOPLE } from '../copy.ts';
import { type QuestionChange, useAddQuestion, useChangeQuestion, useSetMode } from './sfQuestions.ts';
import styles from './sfQuestions.module.css';

const W = PEOPLE.departments.sfq;

/** Whose questions the drawer shows: a department, or the company (`id` null). */
export interface SfTarget {
  id: string | null;
  name: string;
}

export interface SfQuestionsDrawerProps {
  isOpen: boolean;
  target: SfTarget;
  /** Undefined while the read is on its way; `failed` when it could not be read. */
  sets: PilotSfQuestionSets | undefined;
  failed: boolean;
  onClose: () => void;
}

export function SfQuestionsDrawer({ isOpen, target, sets, failed, onClose }: SfQuestionsDrawerProps): ReactNode {
  return (
    <Drawer
      title={target.id === null ? W.companyTitle : W.title(target.name)}
      description={W.description}
      isOpen={isOpen}
      onOpenChange={(open) => !open && onClose()}
      tallOnPhone
      footer={<Button slot="close">{W.close}</Button>}
    >
      {!isOpen ? null : failed ? (
        <InlineMessage variant="error" live>
          {W.failed}
        </InlineMessage>
      ) : sets === undefined ? (
        <div className={styles.skeleton} aria-busy="true" aria-label={W.loading}>
          <SkeletonBar width="60%" />
          <SkeletonBar width="90%" />
          <SkeletonBar width="80%" />
          <SkeletonBar width="70%" />
        </div>
      ) : (
        <SfBody key={target.id ?? 'company'} target={target} sets={sets} />
      )}
    </Drawer>
  );
}

function SfBody({ target, sets }: { target: SfTarget; sets: PilotSfQuestionSets }): ReactNode {
  const viewOnly = useViewOnly();
  const department = target.id === null ? undefined : sets.departments.find((d) => d.department.id === target.id);
  const own = target.id === null || department?.own === true;
  const questions: readonly PilotSfQuestion[] = target.id === null ? sets.company : own ? (department?.questions ?? []) : sets.company;
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [added, setAdded] = useState('');
  const [shown, setShown] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const add = useAddQuestion(() => {
    toast.success(W.added);
    setAdded('');
    setShown(false);
  });
  const change = useChangeQuestion((vars: QuestionChange) => {
    setEditing(null);
    toast.success('text' in vars ? W.saved : 'move' in vars ? W.moved : W.removed);
  });
  const mode = useSetMode((vars) => {
    setConfirming(false);
    toast.success(vars.mode === 'own' ? W.nowOwn(target.name) : W.nowCompany(target.name));
  });
  const busy = add.isPending || change.isPending || mode.isPending;
  const message = writeMessage(add.error) ?? writeMessage(change.error) ?? writeMessage(mode.error);
  const clear = (): void => {
    add.reset();
    change.reset();
    mode.reset();
  };

  const problem = (text: string): string | undefined => (text === '' ? W.empty : text.length > PILOT_SF_QUESTION_MAX ? W.long(PILOT_SF_QUESTION_MAX) : undefined);
  const saveEdit = (question: PilotSfQuestion): void => {
    const text = draft.trim();
    if (problem(text) !== undefined) return setShown(true);
    if (text === question.text) return setEditing(null);
    clear();
    change.mutate({ question, text });
  };
  const addNew = (): void => {
    const text = added.trim();
    setShown(true);
    if (problem(text) !== undefined) return;
    clear();
    add.mutate({ departmentId: target.id, text });
  };

  return (
    <div className={styles.body}>
      {target.id === null ? (
        <p className={styles.note}>{W.companyNote}</p>
      ) : (
        <SegmentedControl
          aria-label={W.choice}
          options={[
            { id: 'company', label: W.choiceCompany },
            { id: 'own', label: W.choiceOwn },
          ]}
          value={own ? 'own' : 'company'}
          onChange={(id) => {
            if (busy || viewOnly || target.id === null) return;
            if (id === 'own' && !own) {
              clear();
              mode.mutate({ departmentId: target.id, mode: 'own' });
            } else if (id === 'company' && own) {
              clear();
              setConfirming(true);
            }
          }}
        />
      )}
      {own ? null : <p className={styles.note}>{W.usesCompany}</p>}
      <ol className={styles.list} aria-label={W.listLabel}>
        {questions.map((question, index) => (
          <li key={question.id} className={styles.row}>
            <span className={styles.number}>{W.number(index + 1)}</span>
            {editing === question.id ? (
              <div className={styles.edit}>
                <TextField
                  label={W.editLabel}
                  value={draft}
                  onChange={(value) => {
                    setDraft(value);
                    change.reset();
                  }}
                  isRequired
                  autoFocus
                  {...(shown && problem(draft.trim()) !== undefined ? { errorMessage: problem(draft.trim())! } : {})}
                />
                <div className={styles.buttons}>
                  <Button size="sm" variant="primary" {...viewOnlyProps(viewOnly)} isPending={change.isPending} pendingLabel={W.saving} onPress={() => saveEdit(question)}>
                    {W.save}
                  </Button>
                  <Button size="sm" isDisabled={change.isPending} onPress={() => setEditing(null)}>
                    {W.cancel}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <span className={styles.text}>{question.text}</span>
                {own ? (
                  <Menu
                    kind="more"
                    label={W.more(index + 1, question.text)}
                    items={[
                      { id: 'edit', label: W.edit, ...(viewOnly ? { disabledReason: W.viewOnly } : {}) },
                      { id: 'up', label: W.moveUp, ...(viewOnly ? { disabledReason: W.viewOnly } : index === 0 ? { disabledReason: W.first } : {}) },
                      { id: 'down', label: W.moveDown, ...(viewOnly ? { disabledReason: W.viewOnly } : index === questions.length - 1 ? { disabledReason: W.last } : {}) },
                      { id: 'delete', label: W.remove, tone: 'danger', ...(viewOnly ? { disabledReason: W.viewOnly } : questions.length === 1 ? { disabledReason: W.onlyOne } : {}) },
                    ]}
                    onAction={(id) => {
                      if (busy) return;
                      clear();
                      if (id === 'edit') {
                        setDraft(question.text);
                        setShown(false);
                        setEditing(question.id);
                      } else if (id === 'up' || id === 'down') change.mutate({ question, move: id });
                      else if (id === 'delete') change.mutate({ question, archived: true });
                    }}
                  />
                ) : (
                  <span />
                )}
              </>
            )}
          </li>
        ))}
      </ol>
      {own ? (
        questions.length >= PILOT_SF_QUESTIONS_MAX ? (
          <p className={styles.note}>{W.full(PILOT_SF_QUESTIONS_MAX)}</p>
        ) : (
          <div className={styles.add}>
            <TextField
              label={W.addLabel}
              description={W.addHelp(PILOT_SF_QUESTION_MAX)}
              value={added}
              onChange={(value) => {
                setAdded(value);
                add.reset();
              }}
              {...(shown && editing === null && problem(added.trim()) !== undefined ? { errorMessage: problem(added.trim())! } : {})}
            />
            <div className={styles.buttons}>
              <Button variant="primary" {...viewOnlyProps(viewOnly)} isPending={add.isPending} pendingLabel={W.adding} onPress={addNew}>
                {W.add}
              </Button>
            </div>
          </div>
        )
      ) : null}
      {message === null ? null : (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      )}
      <Dialog
        variant="confirm"
        title={W.confirmTitle(target.name)}
        description={W.confirmBody}
        isOpen={confirming}
        onOpenChange={(open) => {
          if (!open && !mode.isPending) setConfirming(false);
        }}
        isKeyboardDismissDisabled={mode.isPending}
        actions={
          <>
            <Button slot="close" autoFocus>
              {W.confirmKeep}
            </Button>
            <Button variant="primary" isPending={mode.isPending} pendingLabel={W.confirming} onPress={() => target.id !== null && mode.mutate({ departmentId: target.id, mode: 'company' })}>
              {W.confirmGo}
            </Button>
          </>
        }
      />
    </div>
  );
}
