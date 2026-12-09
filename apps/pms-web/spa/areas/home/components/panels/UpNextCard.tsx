// "Up next": the next one-on-ones, each a link with the person's avatar and when it is; under them, the open action items.
// The card is the panel row's height: three rows and the foot, or a short, centred empty state.
import type { WsHome } from '@pms/contracts/api';
import { Avatar, Card, EmptyState, Icon, Link, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { viewOnlyProps } from '../../../../shared/viewAs/index.ts';
import { HOME_PAGE } from '../../copy.ts';
import { whenText } from '../../model.ts';
import { NavButton } from '../NavButton.tsx';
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
  return (
    <Card
      as="section"
      fixed
      className="motion-rise"
      padding="sm"
      icon="calendar"
      heading={U.title}
      more={{ label: U.more, items: [{ id: 'open', label: U.open, href: '/one-on-ones' }] }}
      {...(empty
        ? {}
        : {
            footer: (
              <span className={styles.foot}>
                <Link variant="standalone" href="/one-on-ones?tab=actions">
                  {U.actions(data.openActions)}
                </Link>
                {data.overdueActions > 0 ? (
                  <StateChip kind="meeting" state="action_overdue">
                    {U.overdue(data.overdueActions)}
                  </StateChip>
                ) : null}
              </span>
            ),
          })}
    >
      {empty ? (
        <EmptyState
          size="compact"
          title={U.empty.title}
          action={
            <NavButton href="/one-on-ones?schedule=new" {...viewOnlyProps(viewOnly)}>
              {U.empty.action}
            </NavButton>
          }
        >
          {U.empty.body}
        </EmptyState>
      ) : (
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
      )}
    </Card>
  );
}
