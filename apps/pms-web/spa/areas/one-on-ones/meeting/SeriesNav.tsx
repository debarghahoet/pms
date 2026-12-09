// The way to the meeting before and after this one in its series.
import type { WsMeetingRef } from '@pms/contracts/api';
import { Link } from '@pms/ui';
import type { ReactNode } from 'react';
import { ONE_ON_ONES } from '../copy.ts';
import { meetingHref, shortDate } from '../model.ts';
import styles from './meeting.module.css';

export function SeriesNav({ previous, next, today }: { previous: WsMeetingRef | null; next: WsMeetingRef | null; today: string }): ReactNode {
  const words = ONE_ON_ONES.meeting;
  if (previous === null && next === null) return null;
  return (
    <nav className={styles.series} aria-label={words.seriesLabel}>
      {previous === null ? null : (
        <Link variant="back" href={meetingHref(previous.id)}>
          {words.previous(shortDate(previous.scheduledOn, today))}
        </Link>
      )}
      {next === null ? null : (
        <span className={styles.seriesNext}>
          <Link variant="standalone" href={meetingHref(next.id)} goTo>
            {words.next(shortDate(next.scheduledOn, today))}
          </Link>
        </span>
      )}
    </nav>
  );
}
