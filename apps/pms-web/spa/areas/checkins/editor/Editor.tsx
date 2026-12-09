// SCR-04, the check-in editor (09 SCR-04, W-03; 11 §11.9, §11.10), in FormShell (CMP-38): the author's draft, saved
// as they type (UX-11) with If-Match from each answer, checked in the submit's frame (D97), and shared on submit,
// when the page becomes the record in place (SCR-05). The state is ./useEditorDraft.ts.
import type { RecordFull } from '@pms/contracts/api';
import { Button, FormShell, FormSteps } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import { type ReactNode, useId, useSyncExternalStore } from 'react';
import { Page } from '../../../shared/layout.tsx';
import checkins from '../checkins.module.css';
import { VisibleToLine } from '../components/VisibleToLine.tsx';
import { CHECKIN, DIALOGS, EDITOR } from '../copy.ts';
import { STEP_LABELS, useSteps } from '../../_kit/useSteps.ts';
import { checkinParts } from '../fields/CheckinFields.tsx';
import { visibleToParts } from '../model.ts';
import { EditorDialogs } from './EditorDialogs.tsx';
import { useEditorDraft } from './useEditorDraft.ts';

const recordApi = getRouteApi('/signed-in/check-ins/$recordId');

export interface EditorProps {
  /** The author's draft, in their `full` view. */
  record: RecordFull;
  /** The submit's answer is in the record's query: the page shows it as SCR-05. */
  onShared: () => void;
}

export function Editor({ record, onShared }: EditorProps): ReactNode {
  const { system } = recordApi.useRouteContext();
  const draft = useEditorDraft(record, onShared);
  const blockedId = useId();
  const readOnly = useSyncExternalStore(system.subscribe, () => system.getSnapshot().notice) === 'read-only';
  // why nothing is sent: a conflict being decided, a discard on its way, or read-only mode (FormShell `blocked`)
  const blocked = draft.conflict ? DIALOGS.conflict.title : draft.discarding === 'sending' ? DIALOGS.discard.pending : readOnly ? EDITOR.readOnly : null;
  const steps = useSteps(
    checkinParts({ model: draft.model, values: draft.values, onChange: draft.change, errors: draft.errors, record, today: draft.today, me: draft.me }),
    draft.check,
    draft.onSubmit,
  );
  const header = {
    title: EDITOR.title(record.subject.displayName, record.programme.title),
    documentTitle: CHECKIN,
    back: EDITOR.back,
    ...(record.onBehalfOf ? { meta: EDITOR.onBehalfOf(record.author.displayName, record.onBehalfOf.displayName) } : {}),
  };
  return (
    <Page width="measure" {...header}>
      <FormShell
        key={draft.shellKey}
        ref={draft.shell}
        variant="draft"
        draft={draft.draft}
        onSave={draft.onSave}
        visibleTo={<VisibleToLine parts={visibleToParts(record.visibleTo, draft.me, record.subject)} />}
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
        <FormSteps aria-label={EDITOR.stepsLabel} steps={steps.steps} current={steps.current} onCurrentChange={steps.onCurrentChange} labels={STEP_LABELS} />
      </FormShell>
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
    </Page>
  );
}
