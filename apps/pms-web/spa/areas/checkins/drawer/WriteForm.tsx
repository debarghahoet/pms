// SCR-04, the check-in editor (09 SCR-04, W-03; 11 §11.9, §11.10), as the form inside the write drawer: FormShell (CMP-38) in its
// drawer layout, so the draft is saved as they type (UX-11) with If-Match from each answer, checked in the submit's frame (D97), and
// shared on submit. A short template is one part; a long one comes a part at a time (the kit's FormSteps). The state is
// ../editor/useEditorDraft.ts.
import type { RecordFull } from '@pms/contracts/api';
import { Button, FormShell } from '@pms/ui';
import { type ReactNode, useId, useSyncExternalStore } from 'react';
import { useWorkspace } from '../../../shared/workspace.ts';
import { oneStepIfShort, StepBody } from '../../_kit/StepBody.tsx';
import { useSteps } from '../../_kit/useSteps.ts';
import checkins from '../checkins.module.css';
import { VisibleToLine } from '../components/VisibleToLine.tsx';
import { DIALOGS, EDITOR, WRITE } from '../copy.ts';
import { EditorDialogs } from '../editor/EditorDialogs.tsx';
import { type EditorExits, useEditorDraft } from '../editor/useEditorDraft.ts';
import { checkinParts } from '../fields/CheckinFields.tsx';
import { visibleToText } from '../model.ts';
import styles from './drawer.module.css';

export interface WriteFormProps extends EditorExits {
  /** The author's draft, in their `full` view. */
  record: RecordFull;
}

export function WriteForm({ record, onShared, onDiscarded }: WriteFormProps): ReactNode {
  const { system } = useWorkspace();
  const draft = useEditorDraft(record, { onShared, onDiscarded });
  const blockedId = useId();
  const readOnly = useSyncExternalStore(system.subscribe, () => system.getSnapshot().notice) === 'read-only';
  // why nothing is sent: a conflict being decided, a discard on its way, or read-only mode (FormShell `blocked`)
  const blocked = draft.conflict ? DIALOGS.conflict.title : draft.discarding === 'sending' ? DIALOGS.discard.pending : readOnly ? EDITOR.readOnly : null;
  const parts = checkinParts({ model: draft.model, values: draft.values, onChange: draft.change, errors: draft.errors, record, today: draft.today, me: draft.me });
  const steps = useSteps(oneStepIfShort(parts, 'groups'), draft.check, draft.onSubmit);
  return (
    <FormShell
      key={draft.shellKey}
      ref={draft.shell}
      layout="drawer"
      label={WRITE.title}
      variant="draft"
      draft={draft.draft}
      onSave={draft.onSave}
      visibleTo={
        <div className={styles.intro}>
          <p className={styles.who}>{EDITOR.title(record.subject.displayName, record.programme.title)}</p>
          {record.onBehalfOf ? <p className={checkins.help}>{EDITOR.onBehalfOf(record.author.displayName, record.onBehalfOf.displayName)}</p> : null}
          <VisibleToLine text={visibleToText(record.visibleTo, draft.me, record.subject)} />
        </div>
      }
      errors={draft.errors}
      {...steps.shell}
      submitLabel={EDITOR.submit(record.subject.displayName)}
      pendingLabel={EDITOR.submitting}
      hint={EDITOR.submitHint}
      end={
        <Button variant="quiet" onPress={() => draft.setDiscarding('asking')} {...(blocked ? { disabledReasonId: blockedId } : {})}>
          {EDITOR.discard}
        </Button>
      }
      {...(blocked ? { blockedReasonId: blockedId } : {})}
    >
      <StepBody steps={steps} label={EDITOR.stepsLabel} labels={EDITOR.steps} />
      {/* the reason a blocked Submit names; the notice bar or the open dialog says it on screen */}
      <span id={blockedId} className={checkins.visuallyHidden}>
        {blocked}
      </span>
      <EditorDialogs
        discarding={draft.discarding}
        onDiscardingChange={draft.setDiscarding}
        onDiscard={() => void draft.discard()}
        conflict={draft.conflict}
        onKeep={draft.keep}
        onLoad={draft.load}
        refusal={draft.refusal}
        onRefusalClose={() => draft.setRefusal(null)}
      />
    </FormShell>
  );
}
