// A new talking point: one field, in a dialog. The text stays until the server has taken it.
import { WS_MEETING_LIMITS } from '@pms/contracts/api';
import { Button, Dialog, TextField, toast } from '@pms/ui';
import { type ReactNode } from 'react';
import { writeMessage } from '../../../shared/write.ts';
import layout from '../components/components.module.css';
import { useResetOnOpen } from '../components/useResetOnOpen.ts';
import { WriteError } from '../components/WriteError.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import { useAddTalkingPoint } from '../mutations.ts';
import type { DialogProps } from './dialogProps.ts';

export function PointDialog({ meeting, isOpen, onOpenChange, onDone }: DialogProps): ReactNode {
  const words = ONE_ON_ONES.agenda;
  const [form, setForm] = useResetOnOpen(isOpen, () => ({ text: '', checked: false }));
  const add = useAddTalkingPoint(meeting.id, {
    onDone: () => {
      toast.success(ONE_ON_ONES.items.pointAdded);
      onDone();
    },
  });
  const trimmed = form.text.trim();
  const tooLong = trimmed.length > WS_MEETING_LIMITS.itemText;
  const error = !form.checked ? undefined : trimmed === '' ? words.textRequired : tooLong ? words.textTooLong(WS_MEETING_LIMITS.itemText) : undefined;
  const submit = (): void => {
    setForm((current) => ({ ...current, checked: true }));
    if (trimmed === '' || tooLong) return;
    add.mutate(trimmed);
  };
  return (
    <Dialog
      variant="form"
      title={words.add}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isKeyboardDismissDisabled={add.isPending}
      actions={
        <>
          <Button slot="close">{ONE_ON_ONES.items.cancel}</Button>
          <Button variant="primary" isPending={add.isPending} pendingLabel={words.adding} onPress={submit}>
            {words.addButton}
          </Button>
        </>
      }
    >
      <div className={layout.fields}>
        <TextField label={words.add} description={words.addHelp} value={form.text} onChange={(text) => setForm((current) => ({ ...current, text }))} isRequired autoFocus {...(error === undefined ? {} : { errorMessage: error })} />
        <WriteError message={writeMessage(add.error)} />
      </div>
    </Dialog>
  );
}
