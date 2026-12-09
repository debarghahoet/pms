// "One-on-ones": who is next, how many were held, and the open action items. One topic.
import type { WsHome } from '@pms/contracts/api';
import { Card, CountUp, Delta, EmptyState, Link, StatusChip } from '@pms/ui';
import type { ReactNode } from 'react';
import { viewOnlyProps } from '../../../../shared/viewAs/index.ts';
import { HOME_PAGE } from '../../copy.ts';
import { whenText } from '../../model.ts';
import { NavButton } from '../NavButton.tsx';
import { SubHeading } from '../SubHeading.tsx';
import styles from './cards.module.css';
import { Meta, MiniList, PersonRow, SeeAll } from './parts.tsx';

const H = HOME_PAGE;

export interface OneOnOnesCardProps {
  data: WsHome['oneOnOnes'];
  period: WsHome['period']['key'];
  today: string;
  viewOnly: boolean;
}

export function OneOnOnesCard({ data: meetings, period, today, viewOnly }: OneOnOnesCardProps): ReactNode {
  const empty = meetings.upcoming.length === 0 && meetings.held === 0 && meetings.previousHeld === 0 && meetings.openActions === 0;
  return (
    <Card as="section" className="motion-rise" heading={H.oneOnOnes.title} actions={<SeeAll href="/one-on-ones" label={H.oneOnOnes.all}>{H.seeAll}</SeeAll>}>
      {empty ? (
        <EmptyState
          size="compact"
          title={H.oneOnOnes.empty.title}
          action={
            <NavButton href="/one-on-ones?schedule=new" {...viewOnlyProps(viewOnly)}>
              {H.oneOnOnes.empty.action}
            </NavButton>
          }
        >
          {H.oneOnOnes.empty.body}
        </EmptyState>
      ) : (
        <div className={styles.cardBody}>
          <SubHeading>{H.oneOnOnes.upNext}</SubHeading>
          <MiniList>
            {meetings.upcoming.slice(0, 2).map((meeting) => (
              <PersonRow key={meeting.id} name={meeting.with.displayName} href={`/one-on-ones/meetings/${meeting.id}`} linkText={H.oneOnOnes.with(meeting.with.displayName)}>
                <Meta>{whenText(meeting.scheduledOn, today, meeting.startTime)}</Meta>
              </PersonRow>
            ))}
          </MiniList>
          <div className={styles.facts}>
            <p className={styles.summary}>
              <span>
                <CountUp value={meetings.held} /> {H.oneOnOnes.heldWord(meetings.held)}
              </span>
              <Delta value={meetings.held - meetings.previousHeld} period={H.period.vs[period]} />
            </p>
            <p className={styles.summary}>
              <Link variant="standalone" href="/one-on-ones?tab=actions">
                {H.oneOnOnes.actions(meetings.openActions)}
              </Link>
              {meetings.overdueActions > 0 ? (
                <StatusChip tone="danger" icon="triangle">
                  {H.oneOnOnes.overdue(meetings.overdueActions)}
                </StatusChip>
              ) : null}
            </p>
          </div>
        </div>
      )}
    </Card>
  );
}
