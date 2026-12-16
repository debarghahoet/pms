// What the signed-in person may do with the request, in the drawer's footer: close, release, decline, read the results,
// answer. Writes are disabled (with the reason) while viewing as someone, and answering is not offered at all. One component
// draws the footer from the facts it is made of (`WsFeedbackFooter`): the request's own read gives them, and so does its row
// in the lists, so while the request is read the footer is drawn the same, its buttons held, and nothing moves when it arrives.
import type { WsFeedbackDetail, WsFeedbackFooter } from '@pms/contracts/api';
import { Button } from '@pms/ui';
import type { ReactNode } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { FEEDBACK } from '../copy.ts';

export type Confirmation = 'close' | 'release' | 'decline';

/** The footer's facts from the request's own read. */
export const factsOf = (detail: WsFeedbackDetail): WsFeedbackFooter => ({
  kind: detail.kind,
  state: detail.state,
  view: detail.view,
  canClose: detail.canClose,
  canRelease: detail.canRelease,
  mine: detail.mine?.state ?? null,
});

export interface RequestActionsProps {
  facts: WsFeedbackFooter;
  viewOnly: boolean;
  /** The request is still being read: the buttons are drawn where they will be, held, and this is the id of the element that says why. */
  heldReasonId?: string;
  onAsk: (what: Confirmation) => void;
  onOpenResults: () => void;
  onOpenResponse: () => void;
}

export function RequestActions({ facts, viewOnly, heldReasonId, onAsk, onOpenResults, onOpenResponse }: RequestActionsProps): ReactNode {
  const canAnswer = facts.mine !== null && facts.state === 'open';
  const canSeeResults = facts.view !== 'none';
  const held = heldReasonId !== undefined;
  // held: a button keeps its box and says why it waits; loaded: a write is off, with the reason, while viewing as someone
  const write = held ? { disabledReasonId: heldReasonId } : viewOnlyProps(viewOnly);
  return (
    <>
      {held ? (
        <VisuallyHidden elementType="span" id={heldReasonId}>
          {FEEDBACK.respond.loading}
        </VisuallyHidden>
      ) : null}
      {facts.canClose ? (
        <Button {...write} onPress={() => onAsk('close')}>
          {FEEDBACK.drawer.close}
        </Button>
      ) : null}
      {facts.canRelease ? (
        <Button {...write} onPress={() => onAsk('release')}>
          {FEEDBACK.drawer.release}
        </Button>
      ) : null}
      {canAnswer && facts.mine === 'pending' ? (
        <Button {...write} onPress={() => onAsk('decline')}>
          {FEEDBACK.drawer.decline}
        </Button>
      ) : null}
      {canSeeResults && facts.kind === 'request' ? (
        <Button variant={canAnswer ? 'secondary' : 'primary'} {...(held ? { disabledReasonId: heldReasonId } : {})} onPress={onOpenResults}>
          {FEEDBACK.drawer.results}
        </Button>
      ) : null}
      {canAnswer && !viewOnly ? (
        <Button variant="primary" {...(held ? { disabledReasonId: heldReasonId } : {})} onPress={onOpenResponse}>
          {facts.mine === 'submitted' ? FEEDBACK.drawer.edit : FEEDBACK.drawer.answer}
        </Button>
      ) : null}
    </>
  );
}
