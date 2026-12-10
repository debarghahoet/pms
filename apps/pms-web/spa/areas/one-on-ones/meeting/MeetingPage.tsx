// The meeting page: its agenda, action items and notes, with Complete, Move and Cancel. A meeting is a page, not a
// panel, because people write in it (docs/design/dashboard-ux-analysis.md section 5). An administrator who is not one
// of the two people gets the header and nothing more.
import type { WsMeetingCadence } from '@pms/contracts/api';
import { Button, Menu } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { istToday } from '../../../format.ts';
import { Page, PageError } from '../../../shared/layout.tsx';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { Dash, DashRow } from '../../_kit/dash.tsx';
import { StateChip } from '../components/StateChip.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import { otherPerson, shortDate, sideOf } from '../model.ts';
import { ActionsCard } from './ActionsCard.tsx';
import { AdminView } from './AdminView.tsx';
import { AgendaCard } from './AgendaCard.tsx';
import { MeetingDialogs } from './MeetingDialogs.tsx';
import { NotesCard } from './NotesCard.tsx';
import { SeriesNav } from './SeriesNav.tsx';

const meetingApi = getRouteApi('/signed-in/one-on-ones/meetings/$id');

export function MeetingPage(): ReactNode {
  const { data, outOfDate } = meetingApi.useLoaderData();
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const overlay = useSearchOverlay('do');
  const [today] = useState(istToday);

  if (data === null) {
    return (
      <Page title={ONE_ON_ONES.meeting.title} back={{ href: '/one-on-ones', label: ONE_ON_ONES.meeting.back }}>
        <PageError>{ONE_ON_ONES.meeting.failed}</PageError>
      </Page>
    );
  }

  const { meeting, content } = data;
  const words = ONE_ON_ONES.meeting;
  const side = sideOf(meeting, session.person.id);
  const participant = meeting.access === 'participant';
  const other = otherPerson(meeting, side.me);
  const canChange = participant && meeting.state === 'scheduled';
  const repeats = meeting.cadence !== 'none';
  const meta = [
    // the other person's designation: the list's rows are one line, so it is said here, with the meeting
    participant ? other.designation : null,
    words.when(shortDate(meeting.scheduledOn, today), meeting.startTime === null ? null : ONE_ON_ONES.time(meeting.startTime)),
    repeats ? words.repeatsEvery[meeting.cadence as Exclude<WsMeetingCadence, 'none'>] : null,
  ].filter((part): part is string => part !== null);

  return (
    <Page
      title={participant ? words.with(other.displayName) : words.between(meeting.organizer.displayName, meeting.participant.displayName)}
      back={{ href: '/one-on-ones', label: words.back }}
      status={<StateChip meeting={meeting} today={today} />}
      meta={words.metaJoin(meta)}
      actions={
        canChange ? (
          <>
            {viewOnly ? null : (
              <Menu
                label={words.more}
                align="end"
                items={[
                  { id: 'reschedule', label: words.reschedule },
                  { id: 'cancel', label: words.cancel, tone: 'danger' },
                ]}
                onAction={(id) => overlay.open(id)}
              />
            )}
            <Button variant="primary" {...viewOnlyProps(viewOnly)} onPress={() => overlay.open('complete')}>
              {words.complete}
            </Button>
          </>
        ) : undefined
      }
    >
      {outOfDate ? <PageError variant="warning" /> : null}
      {content === null ? (
        <AdminView meeting={meeting} today={today} />
      ) : (
        <Dash>
          <SeriesNav previous={content.previous} next={content.next} today={today} />
          <DashRow height="chart" columns="1-1">
            <AgendaCard
              meeting={meeting}
              side={side}
              viewOnly={viewOnly}
              items={content.agenda}
              onAdd={() => overlay.open('point')}
              onEdit={(id) => overlay.open(`item:${id}`)}
              onRemove={(item) => overlay.open(`remove:${item.id}`)}
            />
            <ActionsCard
              meeting={meeting}
              side={side}
              today={today}
              viewOnly={viewOnly}
              items={content.actions}
              onAdd={() => overlay.open('action')}
              onEdit={(id) => overlay.open(`item:${id}`)}
              onRemove={(item) => overlay.open(`remove:${item.id}`)}
            />
          </DashRow>
          <DashRow height="panel" columns="1-1">
            <NotesCard meeting={meeting} side={side} viewOnly={viewOnly} visibility="shared" notes={content.notes} />
            <NotesCard meeting={meeting} side={side} viewOnly={viewOnly} visibility="private" notes={content.notes} />
          </DashRow>
        </Dash>
      )}
      {participant && !viewOnly ? (
        <MeetingDialogs meeting={meeting} content={content} side={side} today={today} doing={overlay.value} canChange={canChange} onOpenChange={overlay.onOpenChange} onClose={overlay.close} />
      ) : null}
    </Page>
  );
}
