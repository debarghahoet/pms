// A goal's details in the drawer: the summary, the goals aligned under it, and the tabs. Presentational: the drawer reads
// the goal and says what each button does.
import type { WsOkrObjectiveDetail } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { AlignedGoals, type AlignedGoalsProps } from './AlignedGoals.tsx';
import { GoalSummary } from './GoalSummary.tsx';
import { GoalTabs } from './GoalTabs.tsx';
import type { KeyResultActions } from './KeyResultsPanel.tsx';
import styles from './detail.module.css';

export interface DetailsProps extends Pick<AlignedGoalsProps, 'onHop' | 'onAlign'> {
  detail: WsOkrObjectiveDetail;
  keyResults: KeyResultActions;
}

export function Details({ detail, onHop, onAlign, keyResults }: DetailsProps): ReactNode {
  return (
    <div className={styles.drawer}>
      <GoalSummary detail={detail} onHop={onHop} />
      <AlignedGoals detail={detail} onHop={onHop} onAlign={onAlign} />
      <GoalTabs detail={detail} actions={keyResults} />
    </div>
  );
}
