// The question asked before a cycle moves to its next stage: start it, open manager review, open calibration, publish the
// grades, close it. The cycle drawer asks it for any stage and the calibration page for publishing; the words, the button and
// the write are the same, so it is one component. A confirm dialog over a drawer is the one overlay stack the UX rules allow.
import type { WsReviewState } from '@pms/contracts/api';
import { Button, Dialog } from '@pms/ui';
import type { ReactNode } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { writeMessage } from '../../../shared/write.ts';
import { REVIEWS } from '../copy.ts';
import { useAdvanceCycle } from '../mutations.ts';
import { WriteError } from './fields.tsx';

export interface AdvanceDialogProps {
  cycleId: string;
  cycleName: string;
  /** The stage the cycle is in now, which the write must name so a double press cannot move it twice. */
  from: WsReviewState;
  /** People with a final grade and without one: what publishing tells the admin it will do. */
  counts: { graded: number; withoutFinal: number };
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
}

export function AdvanceDialog({ cycleId, cycleName, from, counts, isOpen, onOpenChange }: AdvanceDialogProps): ReactNode {
  const viewOnly = useViewOnly();
  const advance = useAdvanceCycle(cycleId, () => onOpenChange(false));
  const step = REVIEWS.cycles.advance[from];
  return (
    <Dialog
      variant="confirm"
      title={step.title(cycleName)}
      description={typeof step.body === 'function' ? step.body(counts.graded, counts.withoutFinal) : step.body}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      isKeyboardDismissDisabled={advance.isPending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {REVIEWS.cycles.advance.cancel}
          </Button>
          <Button variant="primary" isPending={advance.isPending} pendingLabel={REVIEWS.cycles.advance.working} onPress={() => advance.mutate(from)} {...viewOnlyProps(viewOnly)}>
            {step.action}
          </Button>
        </>
      }
    >
      <WriteError message={writeMessage(advance.error)} />
    </Dialog>
  );
}
