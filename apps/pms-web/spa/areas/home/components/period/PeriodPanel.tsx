// The period's panel, under its tabs: the headline figures, then a card for each topic (goals and targets, one-on-ones
// and the review, 360 feedback, and the manager's and admin's blocks when the person is one). Presentational: it is
// given the dashboard and draws it.
import type { WsHome } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { GoalsCard } from '../cards/GoalsCard.tsx';
import { OneOnOnesCard } from '../cards/OneOnOnesCard.tsx';
import { ReviewCard } from '../cards/ReviewCard.tsx';
import { SetupCard } from '../cards/SetupCard.tsx';
import { TargetsCard } from '../cards/TargetsCard.tsx';
import { TeamCard } from '../cards/TeamCard.tsx';
import { FeedbackSection } from './FeedbackSection.tsx';
import { HeadlineFigures } from './HeadlineFigures.tsx';
import styles from './period.module.css';

export interface PeriodPanelProps {
  data: WsHome;
  viewOnly: boolean;
}

export function PeriodPanel({ data, viewOnly }: PeriodPanelProps): ReactNode {
  const { today, goals, targets, oneOnOnes, feedback, review, team, setup, period } = data;
  return (
    <div className={styles.panel}>
      <HeadlineFigures goals={goals} targets={targets} period={period.key} />
      <div className={styles.pair}>
        <GoalsCard data={goals} period={period.key} viewOnly={viewOnly} />
        <TargetsCard data={targets} period={period.key} />
      </div>
      <div className={styles.pair}>
        <OneOnOnesCard data={oneOnOnes} period={period.key} today={today} viewOnly={viewOnly} />
        <ReviewCard data={review} isAdmin={data.isAdmin} today={today} viewOnly={viewOnly} />
      </div>
      <FeedbackSection data={feedback} period={period.key} isManager={data.isManager} />
      {team === null && setup === null ? null : (
        <div className={styles.pair}>
          {team === null ? null : <TeamCard data={team} />}
          {setup === null ? null : <SetupCard data={setup} />}
        </div>
      )}
    </div>
  );
}
