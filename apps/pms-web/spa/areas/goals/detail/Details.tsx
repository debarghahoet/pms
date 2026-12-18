// A goal's details in the drawer: the goals it is aligned to, the summary, its aligned goals, and the tabs. Presentational: the drawer reads
// the goal and says what each button does.
import type { WsOkrObjectiveDetail } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { AlignedGoals, type AlignedGoalsProps } from './AlignedGoals.tsx';
import { Breadcrumb } from './Breadcrumb.tsx';
import { GoalSummary } from './GoalSummary.tsx';
import { GoalTabs } from './GoalTabs.tsx';
import { TargetsSection } from './TargetsSection.tsx';
import type { KeyResultActions } from './KeyResultsPanel.tsx';
import styles from './detail.module.css';

export interface DetailsProps extends Pick<AlignedGoalsProps, 'onHop' | 'onAlign'> {
  detail: WsOkrObjectiveDetail;
  keyResults: KeyResultActions;
}

export function Details({ detail, onHop, onAlign, keyResults }: DetailsProps): ReactNode {
  return (
    <div className={styles.drawer}>
      <Breadcrumb ancestors={detail.ancestors} onHop={onHop} />
      <GoalSummary detail={detail} onHop={onHop} />
      <AlignedGoals detail={detail} onHop={onHop} onAlign={onAlign} />
      <TargetsSection detail={detail} />
      <GoalTabs detail={detail} actions={keyResults} />
    </div>
  );
}
