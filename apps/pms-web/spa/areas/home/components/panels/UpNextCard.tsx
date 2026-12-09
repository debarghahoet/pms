// "Up next": the next one-on-ones, each a link with the person's avatar and when it is; under them, the open action items.
// The card is the panel row's height: three rows and the foot, or a short, centred empty state.
import type { WsHome } from '@pms/contracts/api';
import { Avatar, Card, Icon, Link, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import { whenText } from '../../model.ts';
import { HomeEmptyCard } from '../HomeEmptyCard.tsx';
import styles from './panels.module.css';
import { StateChip } from '../../../../shared/status/StateChip.tsx';

const U = HOME_PAGE.upNext;

export interface UpNextCardProps {
  data: WsHome['oneOnOnes'];
  today: string;
  viewOnly: boolean;
}

export function UpNextCard({ data, today, viewOnly }: UpNextCardProps): ReactNode {
  const empty = data.upcoming.length === 0;
  // while viewing as someone nothing can be scheduled, so the empty card has no button
  if (empty) return <HomeEmptyCard icon="calendar" heading={U.title} message={U.empty.title} {...(viewOnly ? {} : { action: { href: '/one-on-ones?schedule=new', label: U.empty.action } })} />;
  // no action items, no link: "0 action items" would be a link to an empty list
  return (
    <Card
      as="section"
      fixed
      className="motion-rise"
      padding="sm"
      icon="calendar"
      heading={U.title}
      more={{ label: U.more, items: [{ id: 'open', label: U.open, href: '/one-on-ones' }] }}
      {...(data.openActions === 0 && data.overdueActions === 0
        ? {}
        : {
            footer: (
              <span className={styles.foot}>
                {data.openActions === 0 ? null : (
                  <Link variant="standalone" href="/one-on-ones?tab=actions">
                    {U.actions(data.openActions)}
                  </Link>
                )}
                {data.overdueActions > 0 ? (
                  <StateChip kind="meeting" state="action_overdue">
                    {U.overdue(data.overdueActions)}
                  </StateChip>
                ) : null}
              </span>
            ),
          })}
    >

        <ul className={styles.people} role="list">
          {data.upcoming.map((meeting) => (
            <li key={meeting.id} className={styles.person}>
              <Avatar name={meeting.with.displayName} />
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
