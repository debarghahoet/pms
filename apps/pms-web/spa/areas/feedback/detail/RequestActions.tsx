// What the signed-in person may do with the request, in the drawer's footer: close, release, decline, read the results,
// answer. Writes are disabled (with the reason) while viewing as someone, and answering is not offered at all.
import type { WsFeedbackDetail } from '@pms/contracts/api';
import { Button } from '@pms/ui';
import type { ReactNode } from 'react';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { FEEDBACK } from '../copy.ts';

export type Confirmation = 'close' | 'release' | 'decline';

export interface RequestActionsProps {
  detail: WsFeedbackDetail;
  viewOnly: boolean;
  onAsk: (what: Confirmation) => void;
  onOpenResults: () => void;
  onOpenResponse: () => void;
}

export function RequestActions({ detail, viewOnly, onAsk, onOpenResults, onOpenResponse }: RequestActionsProps): ReactNode {
  const canAnswer = detail.mine !== null && detail.state === 'open';
  const canSeeResults = detail.view !== 'none';
  return (
    <>
      {detail.canClose ? (
        <Button {...viewOnlyProps(viewOnly)} onPress={() => onAsk('close')}>
          {FEEDBACK.drawer.close}
        </Button>
      ) : null}
      {detail.canRelease ? (
        <Button {...viewOnlyProps(viewOnly)} onPress={() => onAsk('release')}>
          {FEEDBACK.drawer.release}
        </Button>
      ) : null}
      {canAnswer && detail.mine?.state === 'pending' ? (
        <Button {...viewOnlyProps(viewOnly)} onPress={() => onAsk('decline')}>
          {FEEDBACK.drawer.decline}
        </Button>
      ) : null}
      {canSeeResults && detail.kind === 'request' ? (
        <Button variant={canAnswer ? 'secondary' : 'primary'} onPress={onOpenResults}>
          {FEEDBACK.drawer.results}
        </Button>
      ) : null}
      {canAnswer && !viewOnly ? (
        <Button variant="primary" onPress={onOpenResponse}>
          {detail.mine?.state === 'submitted' ? FEEDBACK.drawer.edit : FEEDBACK.drawer.answer}
        </Button>
      ) : null}
    </>
  );
}
