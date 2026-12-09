import { Button, Dialog, TextArea } from '@pms/ui';
import { type ReactNode, useRef } from 'react';
import { PEOPLE } from '../copy.ts';

/** Where the clipboard can't be used: the invitation, selected, for the person to copy by hand. */
export function CopyFallback({ text, onClose }: { text: string | null; onClose: () => void }): ReactNode {
  const ref = useRef<HTMLTextAreaElement>(null);
  return (
    <Dialog
      variant="form"
      title={PEOPLE.actions.copy}
      description={PEOPLE.actions.copyFailed}
      isOpen={text !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={<Button slot="close">{PEOPLE.close}</Button>}
    >
      {/* it is there to be selected and copied: an edit is thrown away (the kit's TextArea has no read-only mode) */}
      <TextArea ref={ref} label={PEOPLE.actions.copyFallbackLabel} value={text ?? ''} onChange={() => undefined} autoFocus onFocus={() => ref.current?.select()} />
    </Dialog>
  );
}
