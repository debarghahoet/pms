// The self feedback questions of one department, or the company's (pilot, decision P10): a drawer an admin opens from the departments table.
// A department uses the company's questions or its own; with its own, each question can be edited, moved or deleted and one added at the end.
// With the company's, the list is only read here. Going back to the company's, and deleting a question, cannot be undone, so each asks first.
import { PILOT_SF_QUESTION_MAX, PILOT_SF_QUESTIONS_MAX, type PilotSfQuestion, type PilotSfQuestionSets } from '@pms/contracts/api';
import { Button, Dialog, Drawer, InlineMessage, Radio, RadioGroup, SkeletonBar, TextField, useSkeleton } from '@pms/ui';
import type { ReactNode } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { PEOPLE } from '../copy.ts';
import { SfQuestionRow } from './SfQuestionRow.tsx';
import styles from './sfQuestions.module.css';
import { questionProblem, useSfQuestions } from './useSfQuestions.ts';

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
        <SfSkeleton department={target.id !== null} />
      ) : (
        <SfBody key={target.id ?? 'company'} target={target} sets={sets} />
      )}
    </Drawer>
  );
}

/** The drawer's content in its own boxes (a department's choice or the company's note, three questions, the add field), so the content only fades in. */
function SfSkeleton({ department }: { department: boolean }): ReactNode {
  const region = useSkeleton(true);
  return (
    <div className={styles.body} aria-label={W.loading} {...region}>
      {department ? (
        <div className={styles.choiceSkeleton}>
          <span className={styles.line}>
            <SkeletonBar width="50%" />
          </span>
          <span className={styles.helpLine}>
            <SkeletonBar width="70%" />
          </span>
          <span className={styles.optionsLine}>
            <SkeletonBar width="80%" />
          </span>
        </div>
      ) : (
        <p className={styles.note}>
          <SkeletonBar width="70%" />
        </p>
      )}
      <ol className={styles.list} aria-hidden="true">
        {['90%', '70%', '80%'].map((width) => (
          <li key={width} className={styles.row}>
            <span className={styles.number}>
              <SkeletonBar width="60%" />
            </span>
            <span className={styles.text}>
              <SkeletonBar width={width as `${number}%`} />
            </span>
            <span className={styles.menuBox} />
          </li>
        ))}
      </ol>
      <div className={styles.add}>
        <span className={styles.line}>
          <SkeletonBar width="30%" />
        </span>
        <span className={styles.fieldBox} />
        <span className={styles.buttons}>
          <span className={styles.buttonBox} />
        </span>
      </div>
    </div>
  );
}

function SfBody({ target, sets }: { target: SfTarget; sets: PilotSfQuestionSets }): ReactNode {
  const viewOnly = useViewOnly();
  const department = target.id === null ? undefined : sets.departments.find((d) => d.department.id === target.id);
  const own = target.id === null || department?.own === true;
  const questions: readonly PilotSfQuestion[] = target.id === null ? sets.company : own ? (department?.questions ?? []) : sets.company;
  const s = useSfQuestions(target.id, target.name);
  const shown = own ? 'own' : 'company';
  const addProblem = s.shown && s.editing === null ? questionProblem(s.added.trim()) : undefined;

  return (
    <div className={styles.body}>
      {target.id === null ? (
        <p className={styles.note}>{W.companyNote}</p>
      ) : (
        <RadioGroup
          label={W.choice}
          description={viewOnly ? W.viewOnly : s.mode.isPending ? W.switching : W.choiceHelp}
          // while the switch is on its way the choice shows where it is going
          value={s.mode.isPending ? (s.mode.variables?.mode ?? shown) : shown}
          onChange={(id) => {
            if (!s.busy && !viewOnly && id !== shown) s.switchTo(id === 'own' ? 'own' : 'company');
          }}
        >
          <Radio value="company">{W.choiceCompany}</Radio>
          <Radio value="own">{W.choiceOwn}</Radio>
        </RadioGroup>
      )}
      {own ? null : <p className={styles.note}>{W.usesCompany}</p>}
      <ol className={styles.list} aria-label={W.listLabel}>
        {questions.map((question, index) => (
          <SfQuestionRow
            key={question.id}
            question={question}
            number={index + 1}
            count={questions.length}
            editable={own}
            viewOnly={viewOnly}
            editing={s.editing === question.id}
            draft={s.draft}
            showProblems={s.shown}
            isSaving={s.change.isPending}
            onDraft={s.setDraft}
            onEdit={() => !s.busy && s.startEdit(question)}
            onSave={() => s.saveEdit(question)}
            onCancel={() => s.setEditing(null)}
            onChange={(change) => !s.busy && s.run(change)}
            onRemove={(q) => !s.busy && s.askRemove(q)}
          />
        ))}
      </ol>
      {own ? (
        questions.length >= PILOT_SF_QUESTIONS_MAX ? (
          <p className={styles.note}>{W.full(PILOT_SF_QUESTIONS_MAX)}</p>
        ) : (
          <div className={styles.add}>
            <TextField label={W.addLabel} description={W.addHelp(PILOT_SF_QUESTION_MAX)} value={s.added} onChange={s.setAdded} {...(addProblem === undefined ? {} : { errorMessage: addProblem })} />
            <div className={styles.buttons}>
              <Button variant="primary" {...viewOnlyProps(viewOnly)} isPending={s.add.isPending} pendingLabel={W.adding} onPress={s.addNew}>
                {W.add}
              </Button>
            </div>
          </div>
        )
      ) : null}
      {s.message === null ? null : (
        <InlineMessage variant="error" live>
          {s.message}
        </InlineMessage>
      )}
      <Dialog
        variant="confirm"
        title={W.confirmTitle(target.name)}
        description={W.confirmBody}
        isOpen={s.confirming}
        onOpenChange={(open) => {
          if (!open && !s.mode.isPending) s.setConfirming(false);
        }}
        isKeyboardDismissDisabled={s.mode.isPending}
        actions={
          <>
            <Button slot="close" autoFocus>
              {W.confirmKeep}
            </Button>
            <Button variant="danger" isPending={s.mode.isPending} pendingLabel={W.confirming} onPress={s.confirmCompany}>
              {W.confirmGo}
            </Button>
          </>
        }
      >
        {s.confirmMessage === null ? null : (
          <InlineMessage variant="error" live>
            {s.confirmMessage}
          </InlineMessage>
        )}
      </Dialog>
      <Dialog
        variant="confirm"
        title={W.removeTitle}
        description={target.id === null ? W.removeBodyCompany : W.removeBody}
        isOpen={s.removing !== null}
        onOpenChange={(open) => {
          if (!open && !s.change.isPending) s.cancelRemove();
        }}
        isKeyboardDismissDisabled={s.change.isPending}
        actions={
          <>
            <Button slot="close" autoFocus>
              {W.removeKeep}
            </Button>
            <Button variant="danger" isPending={s.change.isPending} pendingLabel={W.removing} onPress={s.confirmRemove}>
              {W.remove}
            </Button>
          </>
        }
      >
        {s.removeMessage === null ? null : (
          <InlineMessage variant="error" live>
            {s.removeMessage}
          </InlineMessage>
        )}
      </Dialog>
    </div>
  );
}
