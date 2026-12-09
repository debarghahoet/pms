import type { WsPeoplePerson } from '@pms/contracts/api';
import { Link } from '@pms/ui';
import type { ReactNode } from 'react';
import { Block } from '../components/frames.tsx';
import { PersonCell } from '../components/PersonCell.tsx';
import { Muted } from '../components/text.tsx';
import { PEOPLE } from '../copy.ts';
import styles from './person.module.css';

export interface ReportsListProps {
  reports: WsPeoplePerson['directReports'];
  /** How many reports the person has, which can be more than are listed. */
  count: number;
  hrefOf: (id: string) => string;
  /** The heading's level: one below what holds the details. */
  level: 2 | 3;
}

/** A person's direct reports, each a link to their details, rows a touch target high. */
export function ReportsList({ reports, count, hrefOf, level }: ReportsListProps): ReactNode {
  return (
    <Block title={PEOPLE.details.reportsHeading} level={level}>
      <ul className={styles.people} role="list">
        {reports.map((report) => (
          <li key={report.id} className={styles.personRow}>
            <Link href={hrefOf(report.id)} variant="standalone">
              <PersonCell name={report.displayName} line={PEOPLE.role(report.designation, report.department?.name ?? null)} />
            </Link>
          </li>
        ))}
      </ul>
      {count > reports.length ? <Muted as="p">{PEOPLE.details.reportsMore(count - reports.length)}</Muted> : null}
    </Block>
  );
}
