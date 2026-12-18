// The drawer's own read and what it shows from it: the details, or the entry form, or the edit form, with the buttons that go
// with each. What is shown follows what the person may do with this target, never the URL alone (./useTargetRead.ts).
import type { WsTarget } from '@pms/contracts/api';
import { Button, Drawer } from '@pms/ui';
import { type ReactNode, useRef } from 'react';
import { istToday } from '../../../format.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { Note } from '../components/text.tsx';
import { useRefocus } from '../components/useRefocus.ts';
import { TARGETS } from '../copy.ts';
import { EntryFields } from '../forms/EntryFields.tsx';
import { FormStack } from '../forms/FormStack.tsx';
import { TargetWhatFields, TargetWhenFields } from '../forms/TargetFields.tsx';
import { newValues, valuesOf } from '../forms/targetValues.ts';
import { useEntryForm } from '../forms/useEntryForm.ts';
import { useGoalChoices } from '../forms/useGoalChoices.ts';
import { useTargetForm } from '../forms/useTargetForm.ts';
import type { TargetsMode } from '../model.ts';
import { DetailsBody } from './DetailsBody.tsx';
import { DetailsFooter, EditFooter, EntryFooter, HeldDetailsFooter } from './Footers.tsx';
import { heldDetailsButtons } from './heldFooter.ts';
import { ReadMessage } from './ReadMessage.tsx';
import { useTargetRead } from './useTargetRead.ts';

export interface TargetPanelProps {
  /** The target's id from the URL, or undefined while closed. */
  id: string | undefined;
  mode: TargetsMode | undefined;
  /** The row the list already has for this id: it names the drawer before its own read arrives. */
  summary: WsTarget | undefined;
  viewOnly: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Moves between the details and a form, in the same drawer and the same history entry. */
  onMode: (mode: TargetsMode | undefined) => void;
  onArchive: (target: WsTarget) => void;
  /** The id to show: the one in the URL, or while the drawer slides away the one it last showed. */
  shownId: string | undefined;
}

export function TargetPanel({ id, shownId, mode, summary, viewOnly, onOpenChange, onMode, onArchive }: TargetPanelProps): ReactNode {
  const { detail, failed, missing, retry, active, enterable, showing } = useTargetRead(shownId, mode);
  const target = detail?.target;

  // both forms live here, not in their views, because the drawer's footer (outside its body) presses them
  const backToDetails = (): void => onMode(undefined);
  const entry = useEntryForm(target ? [target] : [], target?.id, backToDetails);
  const edit = useTargetForm('edit', target?.id, target ? valuesOf(target) : newValues(istToday()), backToDetails);
  const busy = entry.isPending || edit.isPending;
  // the goals the person's target may count toward, read while the edit form is open, for the dates it holds
  const goals = useGoalChoices(target ? [target.subject.id] : [], edit.values.periodFrom, edit.values.periodTo, showing === 'edit');

  // the button that opened a form is gone once the form is there, and so is the form's own when it closes: keep the keyboard in the drawer
  const body = useRef<HTMLDivElement | null>(null);
  useRefocus(body, showing);

  let content: ReactNode;
  // before the target is read: Close, and what its row says the footer will have, held (the same boxes, so nothing moves when it arrives)
  const { session } = useWorkspace();
  let footer: ReactNode = <HeldDetailsFooter held={heldDetailsButtons(summary, session.person.id, session.capabilities.includes('workspace.admin'), istToday())} />;

  if (failed) {
    content = <ReadMessage missing={missing} onRetry={retry} />;
    footer = (
      <Button slot="close" data-footer-lead>
        {TARGETS.details.close}
      </Button>
    );
  } else if (detail === undefined || target === undefined) {
    content = <DetailsBody target={null} summary={summary} entries={[]} changes={[]} />;
  } else if (showing === 'entry') {
    content = <EntryFields form={entry} />;
    footer = <EntryFooter form={entry} viewOnly={viewOnly} onBack={backToDetails} />;
  } else if (showing === 'edit') {
    content = (
      <FormStack>
        <Note>{TARGETS.form.allRequired}</Note>
        <TargetWhatFields form={edit} />
        <TargetWhenFields form={edit} goals={goals} />
      </FormStack>
    );
    footer = <EditFooter form={edit} viewOnly={viewOnly} onBack={backToDetails} />;
  } else {
    content = <DetailsBody target={target} summary={summary} entries={detail.entries} changes={detail.changes} />;
    footer = (
      <DetailsFooter
        canChange={detail.canEdit && active}
        canEnter={enterable}
        viewOnly={viewOnly}
        onArchive={() => onArchive(target)}
        onEdit={() => {
          edit.reset();
          onMode('edit');
        }}
        onEnter={() => {
          entry.reset();
          onMode('entry');
        }}
      />
    );
  }

  const title = showing === 'entry' ? TARGETS.entry.title : showing === 'edit' ? TARGETS.form.editTitle : (target?.metricName ?? summary?.metricName ?? TARGETS.details.title);
  return (
    <Drawer
      title={title}
      {...(target && showing === 'entry' ? { description: TARGETS.entry.description(target.metricName, target.periodLabel) } : {})}
      {...(showing === 'edit' ? { description: TARGETS.form.editDescription } : {})}
      isOpen={id !== undefined}
      onOpenChange={onOpenChange}
      isDismissable={!busy}
      isKeyboardDismissDisabled={busy}
      footer={footer}
    >
      <div ref={body}>{content}</div>
    </Drawer>
  );
}
