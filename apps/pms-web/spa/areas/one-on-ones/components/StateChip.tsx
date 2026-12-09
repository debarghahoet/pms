import type { WsMeetingSummary } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { StateChip as Chip } from '../../../shared/status/StateChip.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import { isOverdue } from '../model.ts';

/** A meeting's status as a word, with the colour and shape of its family. A scheduled meeting whose day has gone by says so. */
export function StateChip({ meeting, today }: { meeting: Pick<WsMeetingSummary, 'state' | 'scheduledOn'>; today: string }): ReactNode {
  if (isOverdue(meeting, today)) return <Chip kind="meeting" state="overdue">{ONE_ON_ONES.state.overdue}</Chip>;
  return (
    <Chip kind="meeting" state={meeting.state}>
      {ONE_ON_ONES.state[meeting.state]}
    </Chip>
  );
}
