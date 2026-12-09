// Home while API-330 loads: the route's `pendingComponent`, which the router shows once the load has taken 300 ms
// (11 §11.4 rule 4). It is imported by ./area.ts, so it is in the eager bundle, not the chunk it stands in for. It is the
// page's own header, sections, tab list, figures and cards, with bars where the data's words will be, so the loaded page
// lands in the same boxes. What depends on who the person is (their getting-started list, a manager's or an admin's
// block) is not drawn: it arrives below or beside what is always there.
import { Card, SkeletonBar } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { CSSProperties, ReactNode } from 'react';
import { CardGrid, Page, Section } from '../../shared/layout.tsx';
import { HOME_PAGE } from './copy.ts';
import styles from './home.module.css';
import { periodOf } from './model.ts';
import { AttentionItem, Figure } from './parts.tsx';
import { PeriodTabs } from './tabs.tsx';

const homeApi = getRouteApi('/signed-in/home');
const H = HOME_PAGE;

function FigureSkeleton({ label, trend }: { label: string; trend?: true }): ReactNode {
  return <Figure loading label={label} value={0} helper="" {...(trend === undefined ? {} : { trend: [] })} href="/home" />;
}

/** A card's frame while it loads: its heading, and a block as tall as its body tends to be (`rows` of 40) with bars at its top. */
function CardSkeleton({ heading, rows }: { heading: string; rows: number }): ReactNode {
  return (
    <Card as="section" heading={heading}>
      <div className={styles.skeletonBlock} style={{ '--rows': rows } as CSSProperties}>
        {[0, 1, 2].map((index) => (
          <span key={index} className={styles.rowTitle}>
            <SkeletonBar width={index === 0 ? '70%' : index === 1 ? '45%' : '58%'} />
          </span>
        ))}
      </div>
    </Card>
  );
}

export function HomePending(): ReactNode {
  const period = periodOf(homeApi.useSearch());
  return (
    <Page title={H.title} meta={<SkeletonBar width="40%" />} busy>
      <Section title={H.attention.title} note={H.attention.note}>
        <Card padding="sm">
          <ul className={styles.rows} role="list">
            {[0, 1, 2, 3].map((index) => (
              <AttentionItem key={index} row={null} index={index} />
            ))}
          </ul>
        </Card>
      </Section>
      <PeriodTabs period={period}>
        <div className={styles.panel}>
          <CardGrid columns={4} dense>
            <FigureSkeleton label={H.tiles.progress} trend />
            <FigureSkeleton label={H.tiles.atRisk} />
            <FigureSkeleton label={H.tiles.achievement} trend />
            <FigureSkeleton label={H.tiles.behind} />
          </CardGrid>
          <div className={styles.pair}>
            <CardSkeleton heading={H.goals.title} rows={12} />
            <CardSkeleton heading={H.targets.title} rows={12} />
          </div>
          <div className={styles.pair}>
            <CardSkeleton heading={H.oneOnOnes.title} rows={8} />
            <CardSkeleton heading={H.review.title} rows={8} />
          </div>
          <Section title={H.feedback.title} note={H.feedback.note}>
            <CardGrid columns={4} dense>
              <FigureSkeleton label={H.feedback.requested} />
              <FigureSkeleton label={H.feedback.toGive} />
              <FigureSkeleton label={H.feedback.received} />
              <FigureSkeleton label={H.feedback.given} />
            </CardGrid>
          </Section>
        </div>
      </PeriodTabs>
    </Page>
  );
}
