import type { WsTarget } from '@pms/contracts/api';
import { Button, Dialog } from '@pms/ui';
import type { ReactNode } from 'react';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { TARGETS } from '../copy.ts';
import { EntryFields } from './EntryFields.tsx';
import { useEntryForm } from './useEntryForm.ts';

export interface EntryDialogProps {
  targets: readonly WsTarget[];
  /** The target the form starts on. */
  initialId?: string | undefined;
  viewOnly: boolean;
  /** The page keeps it mounted and drives this, so it fades out as it closes. */
  isOpen?: boolean;
  onClose: () => void;
}

/** Add an entry in a dialog over the page: from a card, a row's menu, or the header (then with a list to choose a target from). */
export function EntryDialog({ targets, initialId, viewOnly, isOpen = true, onClose }: EntryDialogProps): ReactNode {
  const form = useEntryForm(targets, initialId, onClose);
  return (
    <Dialog
      variant="form"
      title={TARGETS.entry.title}
      {...(form.target ? { description: TARGETS.entry.description(form.target.metricName, form.target.periodLabel) } : {})}
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      isKeyboardDismissDisabled={form.isPending}
      actions={
        <>
          <Button slot="close">{TARGETS.entry.cancel}</Button>
          <Button variant="primary" isPending={form.isPending} pendingLabel={TARGETS.entry.saving} onPress={form.submit} {...viewOnlyProps(viewOnly)}>
            {TARGETS.entry.save}
          </Button>
        </>
      }
    >
      <EntryFields form={form} />
    </Dialog>
  );
}
