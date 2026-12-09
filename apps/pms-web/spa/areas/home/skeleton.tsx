// Home while API-330 loads: the route's `pendingComponent`, which the router shows once the load has taken 300 ms
// (11 §11.4 rule 4). It is imported by ./area.ts, so it is in the eager bundle, not the chunk it stands in for. It is the
// page's own header, sections, tab list, figures and cards, with bars where the data's words will be, so the loaded page
// lands in the same boxes. What depends on who the person is (their getting-started list, a manager's or an admin's
// block) is not drawn: it arrives below or beside what is always there.
import { Card, SkeletonBar } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { CardGrid, Page, Section } from '../../shared/layout.tsx';
import text from './components/text.module.css';
import { AttentionItemSkeleton } from './components/attention/AttentionItem.tsx';
import attention from './components/attention/attention.module.css';
import { PeriodTabs } from './components/period/PeriodTabs.tsx';
import styles from './components/period/period.module.css';
import { HOME_PAGE } from './copy.ts';
import { periodOf } from './route.ts';
import { Kpi } from '../_kit/Kpi.tsx';

const homeApi = getRouteApi('/signed-in/home');
const H = HOME_PAGE;

function FigureSkeleton({ label, trend }: { label: string; trend?: true }): ReactNode {
  return <Kpi loading label={label} value={0} helper="" {...(trend === undefined ? {} : { trend: [] })} href="/home" />;
}

/** A card's frame while it loads: its heading, and a block as tall as its body tends to be (12 or 8 rows of 40) with bars at its top. */
function CardSkeleton({ heading, size }: { heading: string; size: 'tall' | 'short' }): ReactNode {
  return (
    <Card as="section" heading={heading}>
      <div className={styles.skeletonBlock} data-size={size}>
        {[0, 1, 2].map((index) => (
          <span key={index} className={text.title}>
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
          <ul className={attention.rows} role="list">
            {[0, 1, 2, 3].map((index) => (
              <AttentionItemSkeleton key={index} />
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
            <CardSkeleton heading={H.goals.title} size="tall" />
            <CardSkeleton heading={H.targets.title} size="tall" />
          </div>
          <div className={styles.pair}>
            <CardSkeleton heading={H.oneOnOnes.title} size="short" />
            <CardSkeleton heading={H.review.title} size="short" />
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
