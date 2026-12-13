// "Needs attention": what most needs a conversation, six rows in a card of the chart row's height. A row is one compact line, 44
// high: a bare 16 glyph (muted ink; amber or red only for a row that is due or overdue), what it counts, and how many, the count in ink. A row with people behind
// it is one link to them; a row of none is plain muted words, so nothing links to an empty drawer. No lines between rows. A link's name starts
// with the words and the figure it shows, then says where it goes (WCAG 2.5.3, axe's label-content-name-mismatch), and the visible label and
// figure are read as two words by a space between them.
import type { WsInsightsOverview } from '@pms/contracts/api';
import { Card, Icon, type IconName, Link, SkeletonBar, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { type CountState, glyphTone } from '../../../../shared/status/kpiTone.ts';
import { INSIGHTS, type InsightsFigure } from '../../copy.ts';
import { count } from '../../format.ts';
import { pendingFeedback } from '../../figures.ts';
import { insightsHref } from '../../search.ts';
import styles from './overview.module.css';
import type { OverviewProps } from './props.ts';

/** What each row counts, in the words of the state it stands for: `glyphTone` gives its icon's colour: muted, and amber or red only for a row that is due or overdue. */

const ATTENTION: readonly { figure: InsightsFigure; icon: IconName; state: CountState; label: string; count: (o: WsInsightsOverview) => number }[] = [
  { figure: 'goals_stale', icon: 'goal', state: 'at_risk', label: INSIGHTS.attention.rows.goals_stale, count: (o) => o.goals.stale },
  { figure: 'goals_awaiting_approval', icon: 'clipboard', state: 'waiting', label: INSIGHTS.attention.rows.goals_awaiting_approval, count: (o) => o.goals.awaitingApproval },
  { figure: 'goals_off_track', icon: 'goal', state: 'off_track', label: INSIGHTS.attention.rows.goals_off_track, count: (o) => o.goals.offTrack },
  { figure: 'meetings_none', icon: 'calendar', state: 'neutral', label: INSIGHTS.attention.rows.meetings_none, count: (o) => o.oneOnOnes.peopleWithNone },
  { figure: 'targets_behind', icon: 'target', state: 'behind', label: INSIGHTS.attention.rows.targets_behind, count: (o) => o.targets.behind },
  { figure: 'feedback_pending', icon: 'message', state: 'waiting', label: INSIGHTS.attention.rows.feedback_pending, count: (o) => pendingFeedback(o.items) },
];

export function AttentionCard({ overview, search }: OverviewProps): ReactNode {
  return (
    <Card as="section" fixed padding="sm" icon="tasks" heading={INSIGHTS.attention.title} info={INSIGHTS.attention.info}>
      <ul className={styles.rows} role="list">
        {ATTENTION.map((line) => {
          const n = overview === null ? null : line.count(overview);
          if (n === null) {
            return (
              <li key={line.figure} className={styles.row} aria-hidden="true">
                <div className={styles.rowBody}>
                  <span className={styles.glyph} />
                  <span className={styles.label}>
                    <SkeletonBar width="70%" />
                  </span>
                  <span className={styles.number}>
                    <SkeletonBar width="100%" />
                  </span>
                </div>
              </li>
            );
          }
          const body = (
            <>
              <span className={styles.glyph} data-tone={glyphTone(line.state, n)} aria-hidden="true">
                <Icon name={line.icon} size="sm" />
              </span>
              <span className={styles.label}>{line.label}</span>{' '}
              <span className={styles.number}>{count(n)}</span>
            </>
          );
          return (
            <li key={line.figure} className={styles.row}>
              {n > 0 ? (
                <Link variant="standalone" href={insightsHref(search, { figure: line.figure, person: undefined })} aria-label={INSIGHTS.attention.rowName(line.label, n)} className={cx(styles.rowBody)}>
                  {body}
                </Link>
              ) : (
                <div className={styles.rowBody} data-none="">
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
