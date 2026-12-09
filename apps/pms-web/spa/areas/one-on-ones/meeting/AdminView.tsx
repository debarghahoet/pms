// What an administrator sees of a meeting they are not in: who, when and which state, and a line saying why that is all.
import { Card, InlineMessage, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import layout from '../components/components.module.css';
import { StateChip } from '../components/StateChip.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import { type Meeting, whenOf } from '../model.ts';

export function AdminView({ meeting, today }: { meeting: Meeting; today: string }): ReactNode {
  const words = ONE_ON_ONES;
  return (
    <div className={layout.stack}>
      <InlineMessage variant="locked">{words.meeting.adminLocked}</InlineMessage>
      <Card heading={words.meeting.title}>
        <SummaryList
          items={[
            { term: words.list.columns.between, value: words.list.and(meeting.organizer.displayName, meeting.participant.displayName) },
            { term: words.list.columns.when, value: whenOf(meeting, today) },
            { term: words.list.columns.repeats, value: words.cadence[meeting.cadence] },
            { term: words.list.columns.status, value: <StateChip meeting={meeting} today={today} /> },
          ]}
        />
      </Card>
    </div>
  );
}
