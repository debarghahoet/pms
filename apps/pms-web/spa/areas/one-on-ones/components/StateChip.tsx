import type { WsMeetingSummary } from '@pms/contracts/api';
import { StatusChip, type StatusTone } from '@pms/ui';
import type { ReactNode } from 'react';
import { ONE_ON_ONES } from '../copy.ts';
import { isOverdue } from '../model.ts';

/** A meeting's status as a word and an icon, with the tone that supports them. A scheduled meeting whose day has gone by says so. */
export function StateChip({ meeting, today }: { meeting: Pick<WsMeetingSummary, 'state' | 'scheduledOn'>; today: string }): ReactNode {
  if (isOverdue(meeting, today)) return <StatusChip tone="warning" icon="triangle">{ONE_ON_ONES.state.overdue}</StatusChip>;
  const tone: StatusTone = meeting.state === 'completed' ? 'positive' : meeting.state === 'scheduled' ? 'info' : 'neutral';
  const icon = meeting.state === 'completed' ? 'check-circle' : meeting.state === 'scheduled' ? 'circle' : 'circle-slash';
  return (
    <StatusChip tone={tone} icon={icon}>
      {ONE_ON_ONES.state[meeting.state]}
    </StatusChip>
  );
}
