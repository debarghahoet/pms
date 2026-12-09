// The new-goal drawer: opens on `?new=<level>` (and `&parent=<id>` for a goal aligned to another), so the address opens it
// directly and Back closes it. The form inside reports whether its write is running, so the footer's button shows it and
// the drawer cannot be dismissed mid-write.
import type { WsOkrContext, WsOkrLevel } from '@pms/contracts/api';
import { Button, Drawer } from '@pms/ui';
import { type ReactNode, useCallback, useState } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { GOALS } from '../copy.ts';
import { CreateForm } from './CreateForm.tsx';
import { FORM_ID } from './shared.ts';

export interface CreateDrawerProps {
  /** The level in the URL, or undefined while the drawer is closed. */
  level: WsOkrLevel | undefined;
  /** The goal the new one is aligned to, from the URL. */
  parentId: string | undefined;
  /** The quarter the list shows: the form starts there. */
  period: string;
  context: WsOkrContext | null;
  onOpenChange: (isOpen: boolean) => void;
}

export function CreateDrawer({ level, parentId, period, context, onOpenChange }: CreateDrawerProps): ReactNode {
  const [pending, setPending] = useState(false);
  const viewOnly = useViewOnly();
  const onPending = useCallback((next: boolean) => setPending(next), []);
  return (
    <Drawer
      title={GOALS.form.createTitle}
      size="lg"
      isOpen={level !== undefined}
      onOpenChange={onOpenChange}
      isDismissable={!pending}
      isKeyboardDismissDisabled={pending}
      footer={
        <>
          <Button slot="close">{GOALS.cancel}</Button>
          <Button variant="primary" type="submit" form={FORM_ID} isPending={pending} pendingLabel={GOALS.form.creating} {...viewOnlyProps(viewOnly)}>
            {GOALS.form.create}
          </Button>
        </>
      }
    >
      {level === undefined ? null : <CreateForm key={`${level}:${parentId ?? ''}`} initialLevel={level} parentId={parentId} period={period} context={context} onClose={() => onOpenChange(false)} onPending={onPending} />}
    </Drawer>
  );
}
