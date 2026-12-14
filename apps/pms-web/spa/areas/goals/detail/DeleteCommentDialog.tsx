// The confirmation for deleting a comment. Its panel keeps it mounted and drives `isOpen` (so it fades out as it closes) and keys
// each opening, so it opens on "Keep comment", the harmless choice, and a refusal from an earlier comment is never left over.
import { Button, Dialog, toast } from '@pms/ui';
import type { ReactNode } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useWrite } from '../../../shared/write.ts';
import { Refusal } from '../components/Refusal.tsx';
import { GOALS } from '../copy.ts';
import { deleteComment, GOAL_READS } from '../queries.ts';

export function DeleteCommentDialog({ commentId, isOpen, onClose }: { commentId: string; isOpen: boolean; onClose: () => void }): ReactNode {
  const viewOnly = useViewOnly();
  const remove = useWrite(deleteComment, {
    invalidates: GOAL_READS,
    onDone: () => {
      onClose();
      toast.success(GOALS.confirm.deleteComment.done);
    },
  });
  return (
    <Dialog
      variant="confirm"
      title={GOALS.confirm.deleteComment.title}
      description={GOALS.confirm.deleteComment.body}
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      isKeyboardDismissDisabled={remove.isPending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {GOALS.confirm.deleteComment.keep}
          </Button>
          <Button variant="danger" isPending={remove.isPending} pendingLabel={GOALS.confirm.working} {...viewOnlyProps(viewOnly)} onPress={() => remove.mutate(commentId)}>
            {GOALS.confirm.deleteComment.confirm}
          </Button>
        </>
      }
    >
      <Refusal error={remove.error} />
    </Dialog>
  );
}
