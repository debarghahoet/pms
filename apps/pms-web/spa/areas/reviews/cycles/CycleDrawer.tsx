// A cycle's drawer, opened by `?detail=`: where it stands, who has done what, the one action that moves it on (asked again
// in a dialog, the only overlay allowed over a drawer), and the form that gives chosen people more time, inline.
import type { WsReviewCycleSummary } from '@pms/contracts/api';
import { Button, Drawer, InlineMessage } from '@pms/ui';
import { type ReactNode, useId, useState } from 'react';
import { istToday } from '../../../format.ts';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { AdvanceDialog } from '../components/AdvanceDialog.tsx';
import { Hint } from '../components/layout.tsx';
import { useLastShown } from '../components/useLastShown.ts';
import { REVIEWS } from '../copy.ts';
import { nextState } from '../model.ts';
import { isMissingRead, useCycleRead } from '../queries.ts';
import { CycleBody } from './CycleBody.tsx';

const D = REVIEWS.cycles.drawer;

export interface CycleDrawerProps {
  /** The cycle's id from the URL, or undefined while closed. */
  id: string | undefined;
  /** The row the list already has for this id: it names the drawer before its own read arrives. */
  summary: WsReviewCycleSummary | undefined;
  onOpenChange: (isOpen: boolean) => void;
}

export function CycleDrawer({ id, summary, onOpenChange }: CycleDrawerProps): ReactNode {
  const viewOnly = useViewOnly();
  const reasonId = useId();
  const read = useCycleRead(useLastShown(id));
  const detail = read.data;
  const [confirming, setConfirming] = useState(false);

  const cycle = detail?.cycle ?? summary;
  const state = cycle?.state;
  const step = state === undefined || nextState(state) === null ? null : REVIEWS.cycles.advance[state];
  const counts = detail?.counts ?? summary?.counts;
  const graded = counts?.graded ?? 0;
  const nothingToPublish = state === 'calibration' && detail !== undefined && detail.counts.graded === 0;

  let body: ReactNode;
  if (read.isError && detail === undefined) {
    body = isMissingRead(read.error) ? (
      <InlineMessage variant="info">{D.missing}</InlineMessage>
    ) : (
      <InlineMessage variant="error" actions={<Button size="sm" onPress={() => void read.refetch()}>{REVIEWS.tryAgain}</Button>}>
        {D.failed}
      </InlineMessage>
    );
  } else {
    body = <CycleBody detail={detail ?? null} summary={summary} today={istToday()} viewOnly={viewOnly} />;
  }

  return (
    <Drawer
      title={cycle?.name ?? D.title}
      description={state === undefined ? undefined : REVIEWS.stageNote[state]}
      size="lg"
      isOpen={id !== undefined}
      onOpenChange={onOpenChange}
      footer={
        <>
          <Button slot="close" data-footer-lead>{D.close}</Button>
          {step === null ? null : (
            <Button variant="primary" onPress={() => setConfirming(true)} {...(nothingToPublish ? { disabledReasonId: reasonId } : viewOnlyProps(viewOnly))}>
              {step.action}
            </Button>
          )}
          {nothingToPublish ? <Hint id={reasonId}>{REVIEWS.cycles.advance.nothingToPublish}</Hint> : null}
        </>
      }
    >
      {body}
      {state !== undefined && step !== null && detail !== undefined ? (
        <AdvanceDialog
          cycleId={detail.cycle.id}
          cycleName={detail.cycle.name}
          from={state}
          counts={{ graded, withoutFinal: Math.max(0, detail.counts.total - graded) }}
          isOpen={confirming}
          onOpenChange={setConfirming}
        />
      ) : null}
    </Drawer>
  );
}
