// A goal's status and stage as chips: always a word, the tone and the icon only support it. Small, and shared by the
// list, the alignment tree and the drawer.
import type { WsOkrObjectiveSummary, WsOkrStatus } from '@pms/contracts/api';
import { type ProgressTone, StatusChip, type StatusTone } from '@pms/ui';
import type { ReactNode } from 'react';
import { GOALS } from '../copy.ts';
import { Muted } from './text.tsx';

const STATUS_TONE: Readonly<Record<WsOkrStatus, StatusTone>> = { on_track: 'positive', at_risk: 'warning', off_track: 'danger' };
export const BAR_TONE: Readonly<Record<WsOkrStatus, ProgressTone>> = { on_track: 'positive', at_risk: 'warning', off_track: 'danger' };
const STATUS_ICON = { on_track: 'check-circle', at_risk: 'triangle', off_track: 'error' } as const;

/** A status as a chip. */
export function StatusPill({ status }: { status: WsOkrStatus }): ReactNode {
  return (
    <StatusChip tone={STATUS_TONE[status]} icon={STATUS_ICON[status]}>
      {GOALS.statuses[status]}
    </StatusChip>
  );
}

type Stage = Pick<WsOkrObjectiveSummary, 'state' | 'approvalState'>;

/** Where the goal is: a draft says where it is in approval; the others say active, closed or cancelled. */
function stageOf(goal: Stage): { label: string; tone: StatusTone } {
  if (goal.state === 'draft') {
    if (goal.approvalState === 'submitted') return { label: GOALS.states.submitted, tone: 'info' };
    if (goal.approvalState === 'returned') return { label: GOALS.states.returned, tone: 'warning' };
    return { label: GOALS.states.draft, tone: 'neutral' };
  }
  return { label: GOALS.states[goal.state], tone: 'neutral' };
}

export function StagePill({ goal }: { goal: Stage }): ReactNode {
  const stage = stageOf(goal);
  return <StatusChip tone={stage.tone}>{stage.label}</StatusChip>;
}

/** A status chip beside a key result's latest update, or the words for none yet. */
export function LatestStatus({ status }: { status: WsOkrStatus | null }): ReactNode {
  return status === null ? <Muted>{GOALS.kr.noUpdate}</Muted> : <StatusPill status={status} />;
}
