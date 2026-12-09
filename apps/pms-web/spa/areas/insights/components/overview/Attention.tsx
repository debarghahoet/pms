import type { WsInsightsOverview } from '@pms/contracts/api';
import { Card, CountUp, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { Section } from '../../../../shared/layout.tsx';
import { INSIGHTS, type InsightsFigure } from '../../copy.ts';
import { pendingFeedback } from '../../figures.ts';
import { Muted } from '../Muted.tsx';
import { rise } from './motion.ts';
import styles from './overview.module.css';
import type { OverviewProps } from './props.ts';
import { SeePeople } from './SeePeople.tsx';

const ATTENTION: readonly { figure: InsightsFigure; label: string; count: (o: WsInsightsOverview) => number }[] = [
  { figure: 'goals_stale', label: INSIGHTS.attention.rows.goals_stale, count: (o) => o.goals.stale },
  { figure: 'goals_awaiting_approval', label: INSIGHTS.attention.rows.goals_awaiting_approval, count: (o) => o.goals.awaitingApproval },
  { figure: 'goals_off_track', label: INSIGHTS.attention.rows.goals_off_track, count: (o) => o.goals.offTrack },
  { figure: 'meetings_none', label: INSIGHTS.attention.rows.meetings_none, count: (o) => o.oneOnOnes.peopleWithNone },
  { figure: 'targets_behind', label: INSIGHTS.attention.rows.targets_behind, count: (o) => o.targets.behind },
  { figure: 'feedback_pending', label: INSIGHTS.attention.rows.feedback_pending, count: (o) => pendingFeedback(o.items) },
];

/** What needs a conversation, first on the page: six lines with a count each, and the people behind a count one press away. */
export function Attention({ overview, search }: OverviewProps): ReactNode {
  return (
    <Section title={INSIGHTS.attention.title} note={INSIGHTS.attention.note}>
      <Card padding="sm" {...rise(overview !== null)}>
        <ul className={styles.rows}>
          {ATTENTION.map((line) => {
            const n = overview === null ? null : line.count(overview);
            return (
              <li key={line.figure} className={styles.row}>
                <span className={styles.rowLabel}>{line.label}</span>
                <span className={styles.count}>{n === null ? <SkeletonBar width="100%" /> : <CountUp value={n} />}</span>
                <span className={styles.action}>
                  {n === null ? (
                    <SkeletonBar width="100%" />
                  ) : n === 0 ? (
                    <Muted>{INSIGHTS.attention.none}</Muted>
                  ) : (
                    <SeePeople figure={line.figure} search={search} label={INSIGHTS.attention.seeLabel(line.label)}>
                      {INSIGHTS.attention.see}
                    </SeePeople>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </Card>
    </Section>
  );
}
