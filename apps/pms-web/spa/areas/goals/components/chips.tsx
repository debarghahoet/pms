// A goal's status and stage as chips: always a word, the family's colour and shape only support it. Small, and shared by the
// list, the alignment tree and the drawer.
import type { WsOkrObjectiveSummary, WsOkrStatus } from '@pms/contracts/api';
import { type ProgressTone } from '@pms/ui';
import type { ReactNode } from 'react';
import { StateChip } from '../../../shared/status/StateChip.tsx';
import { GOALS } from '../copy.ts';
import { Muted } from './text.tsx';

/** Progress is one colour (indigo); the status chip beside it says how it is going, in words, so a bar never carries it alone. */
export const BAR_TONE: Readonly<Record<WsOkrStatus, ProgressTone>> = { on_track: 'accent', at_risk: 'accent', off_track: 'accent' };

/** A status as a chip. */
export function StatusPill({ status }: { status: WsOkrStatus }): ReactNode {
  return (
    <StateChip kind="progress" state={status}>
      {GOALS.statuses[status]}
    </StateChip>
  );
}

type Stage = Pick<WsOkrObjectiveSummary, 'state' | 'approvalState'>;

/** Where the goal is: a draft says where it is in approval; the others say active, closed or cancelled. */
export function StagePill({ goal }: { goal: Stage }): ReactNode {
  if (goal.state === 'draft') {
    if (goal.approvalState === 'submitted') return <StateChip kind="goalStage" state="submitted">{GOALS.states.submitted}</StateChip>;
    if (goal.approvalState === 'returned') return <StateChip kind="goalStage" state="returned">{GOALS.states.returned}</StateChip>;
    return <StateChip kind="goalStage" state="draft">{GOALS.states.draft}</StateChip>;
  }
  return <StateChip kind="goalState" state={goal.state}>{GOALS.states[goal.state]}</StateChip>;
}

/** A status chip beside a key result's latest update, or the words for none yet. */
export function LatestStatus({ status }: { status: WsOkrStatus | null }): ReactNode {
  return status === null ? <Muted>{GOALS.kr.noUpdate}</Muted> : <StatusPill status={status} />;
}
