// "Up next": the next one-on-ones, each a link with the person's avatar and when it is. Only those "Needs your attention" does not already
// hold (ui-standards 5.3), so it shows what is scheduled further on. The card is the panel row's height: three rows, or a short, centred line.
import type { WsHome } from '@pms/contracts/api';
import { Avatar, Card, Icon, Link, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import { whenText } from '../../model.ts';
import { HomeEmptyCard } from '../HomeEmptyCard.tsx';
import styles from './panels.module.css';

const U = HOME_PAGE.upNext;

export interface UpNextCardProps {
  /** The meetings to list: the next ones, less those the attention list holds (`upNextMeetings`). */
  meetings: WsHome['oneOnOnes']['upcoming'];
  today: string;
  /** The running quarter is the one chosen; otherwise the list is today's and its title says so. */
  current?: boolean;
}

export function UpNextCard({ meetings, today, current = true }: UpNextCardProps): ReactNode {
  const title = current ? U.title : U.titleToday;
  if (meetings.length === 0) return <HomeEmptyCard icon="calendar" kind="rows" heading={title} message={U.empty} />;
  return (
    <Card
      as="section"
      fixed
      padding="sm"
      icon="calendar"
      heading={title}
      more={{
        label: U.more,
        items: [
          { id: 'open', label: U.open, href: '/one-on-ones' },
          { id: 'actions', label: U.openActions, href: '/one-on-ones?tab=actions' },
        ],
      }}
    >
      <ul className={styles.people} role="list">
        {meetings.map((meeting) => (
          <li key={meeting.id} className={styles.person}>
            <Avatar name={meeting.with.displayName} size="sm" />
            <Link variant="standalone" href={`/one-on-ones/meetings/${meeting.id}`} className={cx(styles.personLink)}>
              <span className={styles.personName}>{meeting.with.displayName}</span>
              <span className={styles.personWhen}>{whenText(meeting.scheduledOn, today, meeting.startTime)}</span>
            </Link>
            <Icon name="chevron" direction="right" className={cx(styles.go)} />
          </li>
        ))}
      </ul>
    </Card>
  );
}
