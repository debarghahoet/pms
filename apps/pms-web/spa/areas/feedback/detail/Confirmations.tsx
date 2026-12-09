// The confirm dialogs that open over the request's drawer (the one stack allowed): close the request, release its
// results, or decline to answer. Each knows its own write; the drawer knows only which one is asked for.
import type { WsFeedbackDetail } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import type { ReactNode } from 'react';
import { writeMessage } from '../../../shared/write.ts';
import { DeclineDialog } from '../common/DeclineDialog.tsx';
import { FEEDBACK } from '../copy.ts';
import { useCloseRequest, useReleaseRequest } from '../mutations.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import type { Confirmation } from './RequestActions.tsx';

export interface ConfirmationsProps {
  /** The request in the drawer; undefined while none is open. */
  requestId: string | undefined;
  /** Which dialog is open, if any. */
  asking: Confirmation | null;
  /** What the dialogs say about the request, once it has been read. */
  detail: WsFeedbackDetail | undefined;
  /** Close whichever is open. */
  onDismiss: () => void;
}

export function Confirmations({ requestId, asking, detail, onDismiss }: ConfirmationsProps): ReactNode {
  const close = useCloseRequest(() => {
    onDismiss();
    toast.success(FEEDBACK.confirmClose.done);
  });
  const release = useReleaseRequest(() => {
    onDismiss();
    toast.success(FEEDBACK.confirmRelease.done, { description: FEEDBACK.confirmRelease.doneNext(detail?.subject.displayName ?? '') });
  });
  const dismissed = (isOpen: boolean): void => {
    if (!isOpen) onDismiss();
  };
  const subject = detail?.subject.displayName ?? '';
  return (
    <>
      <ConfirmDialog
        title={FEEDBACK.confirmClose.title}
        body={FEEDBACK.confirmClose.body}
        keep={FEEDBACK.confirmClose.keep}
        confirm={FEEDBACK.confirmClose.confirm}
        confirming={FEEDBACK.confirmClose.closing}
        isOpen={asking === 'close'}
        onOpenChange={dismissed}
        isPending={close.isPending}
        onConfirm={() => requestId !== undefined && close.mutate(requestId)}
        error={writeMessage(close.error)}
      />
      <ConfirmDialog
        title={FEEDBACK.confirmRelease.title}
        body={(detail?.anonymity === 'anonymous' ? FEEDBACK.confirmRelease.bodyAnonymous : FEEDBACK.confirmRelease.body)(subject)}
        keep={FEEDBACK.confirmRelease.keep}
        confirm={FEEDBACK.confirmRelease.confirm}
        confirming={FEEDBACK.confirmRelease.releasing}
        isOpen={asking === 'release'}
        onOpenChange={dismissed}
        isPending={release.isPending}
        onConfirm={() => requestId !== undefined && release.mutate(requestId)}
        error={writeMessage(release.error)}
      />
      <DeclineDialog requestId={requestId} isOpen={asking === 'decline'} onOpenChange={dismissed} />
    </>
  );
}
