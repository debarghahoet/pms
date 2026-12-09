// The period's panel, under its tabs: the headline figures, the getting-started card (given, since it holds a write of its
// own), then a card for each topic (goals and targets, one-on-ones and the review, 360 feedback, and the manager's and
// admin's blocks when the person is one). Each row's cards are as tall as their own content, so a short card leaves no
// empty area behind. Presentational: it is given the dashboard and draws it.
import type { WsHome } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { FeedbackCard } from '../cards/FeedbackCard.tsx';
import { GoalsCard } from '../cards/GoalsCard.tsx';
import { OneOnOnesCard } from '../cards/OneOnOnesCard.tsx';
import { ReviewCard } from '../cards/ReviewCard.tsx';
import { SetupCard } from '../cards/SetupCard.tsx';
import { TargetsCard } from '../cards/TargetsCard.tsx';
import { TeamCard } from '../cards/TeamCard.tsx';
import { HeadlineFigures } from './HeadlineFigures.tsx';
import styles from './period.module.css';

export interface PeriodPanelProps {
  data: WsHome;
  viewOnly: boolean;
  /** The getting-started section, under the figures. */
  checklist: ReactNode;
}

export function PeriodPanel({ data, viewOnly, checklist }: PeriodPanelProps): ReactNode {
  const { today, goals, targets, oneOnOnes, feedback, review, team, setup, period } = data;
  return (
    <div className={styles.panel}>
      <HeadlineFigures goals={goals} targets={targets} period={period.key} />
      {checklist}
      <div className={styles.pair}>
        <GoalsCard data={goals} period={period.key} viewOnly={viewOnly} />
        <TargetsCard data={targets} period={period.key} />
      </div>
      <div className={styles.trio}>
        <OneOnOnesCard data={oneOnOnes} period={period.key} today={today} viewOnly={viewOnly} />
        <ReviewCard data={review} isAdmin={data.isAdmin} today={today} viewOnly={viewOnly} />
        <FeedbackCard data={feedback} period={period.key} isManager={data.isManager} />
      </div>
      {team === null ? null : <TeamCard data={team} />}
      {setup === null ? null : <SetupCard data={setup} />}
    </div>
  );
}
