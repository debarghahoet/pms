// A KPI's history, newest first, under its check-in cadence: each month with a check-in shows the person's; at the end of each period the manager's rating
// for that period sits with its last month, with its comment.
import type { PilotKpi } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { RatingChip } from '../../../shared/status/RatingChip.tsx';
import { KPI_DRAWER, monthLabel } from '../copy.ts';
import { lastMonthOf } from '../model.ts';
import styles from './kpis.module.css';
import { Muted, Written } from './parts.tsx';

export interface HistoryProps {
  kpi: PilotKpi;
  /** The KPI's person, by name: whose check-in it is. */
  personName: string;
  /** The viewer is that person: "Your check-in". */
  isSelf: boolean;
  /** The months to leave out, because the drawer's form already shows them. */
  leaveOut?: readonly string[];
}

export function History({ kpi, personName, isSelf, leaveOut = [] }: HistoryProps): ReactNode {
  const words = KPI_DRAWER.history;
  const months = [...new Set([...kpi.notes.map((n) => n.month), ...kpi.ratings.map((r) => lastMonthOf(r.periodId))])].filter((m) => !leaveOut.includes(m)).sort().reverse();
  // the cadence leads, so the viewer knows which months a check-in is asked for
  const cadence = <Muted>{words.cadence(kpi.checkin)}</Muted>;
  if (months.length === 0) {
    return (
      <div className={styles.stack}>
        {cadence}
        <Muted>{words.none}</Muted>
      </div>
    );
  }
  return (
    <div className={styles.stack}>
      {cadence}
      <ul className={styles.history} role="list">
        {months.map((month) => {
          const note = kpi.notes.find((n) => n.month === month);
          const ratings = kpi.ratings.filter((r) => lastMonthOf(r.periodId) === month);
          return (
            <li key={month} className={styles.month}>
              <span>{monthLabel(month)}</span>
              {note === undefined ? null : (
                <div className={styles.entry}>
                  <Muted>{isSelf ? words.yourNote : words.noteBy(personName)}</Muted>
                  <Written>{note.comment}</Written>
                </div>
              )}
              {ratings.map((rating) => (
                <div key={rating.periodId} className={styles.entry}>
                  <Muted>{words.rating(rating.periodId, rating.by.displayName)}</Muted>
                  <div className={styles.ratingEntry}>
                    <RatingChip level={rating.level} />
                    {rating.comment === '' ? null : <Written>{rating.comment}</Written>}
                  </div>
                </div>
              ))}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
