// The buttons under a target's drawer: one set for the details, one for either of its forms.
import { Button } from '@pms/ui';
import { type ReactNode, useId } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { PAGE_STATES } from '../../../shared/copy.ts';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { TARGETS } from '../copy.ts';
import type { EntryForm } from '../forms/useEntryForm.ts';
import type { TargetForm } from '../forms/useTargetForm.ts';
import type { HeldDetailsButtons } from './heldFooter.ts';

/** The details footer while the target is read: Close, which leads and never moves, and the buttons the target's row says it will have, held with their reason. */
export function HeldDetailsFooter({ held }: { held: HeldDetailsButtons | null }): ReactNode {
  const reasonId = useId();
  return (
    <>
      <Button slot="close" data-footer-lead>
        {TARGETS.details.close}
      </Button>
      {held === null ? null : (
        <>
          <VisuallyHidden elementType="span" id={reasonId}>
            {PAGE_STATES.reloading}
          </VisuallyHidden>
          {held.change ? (
            <Button variant="danger" disabledReasonId={reasonId}>
              {TARGETS.details.archive}
            </Button>
          ) : null}
          {held.change ? <Button disabledReasonId={reasonId}>{TARGETS.details.edit}</Button> : null}
          {held.enter ? (
            <Button variant="primary" disabledReasonId={reasonId}>
              {TARGETS.addEntry}
            </Button>
          ) : null}
        </>
      )}
    </>
  );
}

export interface DetailsFooterProps {
  /** The person may edit and archive this target (and it is active). */
  canChange: boolean;
  /** The person may add an entry to it today. */
  canEnter: boolean;
  viewOnly: boolean;
  onArchive: () => void;
  onEdit: () => void;
  onEnter: () => void;
}

/** Close, then what the person may do with the target: the primary action (add an entry) last. Writes are disabled with the reason while view-only. */
export function DetailsFooter({ canChange, canEnter, viewOnly, onArchive, onEdit, onEnter }: DetailsFooterProps): ReactNode {
  return (
    <>
      <Button slot="close" data-footer-lead>{TARGETS.details.close}</Button>
      {canChange ? (
        <Button variant="danger" onPress={onArchive} {...viewOnlyProps(viewOnly)}>
          {TARGETS.details.archive}
        </Button>
      ) : null}
      {canChange ? (
        <Button onPress={onEdit} {...viewOnlyProps(viewOnly)}>
          {TARGETS.details.edit}
        </Button>
      ) : null}
      {canEnter ? (
        <Button variant="primary" onPress={onEnter} {...viewOnlyProps(viewOnly)}>
          {TARGETS.addEntry}
        </Button>
      ) : null}
    </>
  );
}

export interface FormFooterProps {
  cancel: string;
  save: string;
  saving: string;
  isPending: boolean;
  viewOnly: boolean;
  onCancel: () => void;
  onSave: () => void;
}

/** Cancel (back to the details) and the save: both of the drawer's forms. */
export function FormFooter({ cancel, save, saving, isPending, viewOnly, onCancel, onSave }: FormFooterProps): ReactNode {
  return (
    <>
      <Button onPress={onCancel}>{cancel}</Button>
      <Button variant="primary" isPending={isPending} pendingLabel={saving} onPress={onSave} {...viewOnlyProps(viewOnly)}>
        {save}
      </Button>
    </>
  );
}

export interface FormPaneFooterProps<Form> {
  form: Form;
  viewOnly: boolean;
  /** Back to the details, in the same drawer. */
  onBack: () => void;
}

/** The entry form's footer: leaving it forgets what was typed. */
export function EntryFooter({ form, viewOnly, onBack }: FormPaneFooterProps<EntryForm>): ReactNode {
  return (
    <FormFooter
      cancel={TARGETS.entry.cancel}
      save={TARGETS.entry.save}
      saving={TARGETS.entry.saving}
      isPending={form.isPending}
      viewOnly={viewOnly}
      onCancel={() => {
        form.reset();
        onBack();
      }}
      onSave={form.submit}
    />
  );
}

/** The edit form's footer: leaving it forgets what was typed. */
export function EditFooter({ form, viewOnly, onBack }: FormPaneFooterProps<TargetForm>): ReactNode {
  return (
    <FormFooter
      cancel={TARGETS.form.cancel}
      save={TARGETS.form.save}
      saving={TARGETS.form.saving}
      isPending={form.isPending}
      viewOnly={viewOnly}
      onCancel={() => {
        form.reset();
        onBack();
      }}
      onSave={() => form.submit()}
    />
  );
}
