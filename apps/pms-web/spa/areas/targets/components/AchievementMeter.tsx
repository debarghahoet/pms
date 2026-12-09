import type { WsTarget } from '@pms/contracts/api';
import { ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatPercent, paceBarTone } from '../model.ts';
import styles from './components.module.css';

/** The achievement as a bar with its figure, for a table cell: named by the target's metric, with the figure as its text. */
export function AchievementMeter({ target }: { target: Pick<WsTarget, 'achievementPercent' | 'pace' | 'metricName'> }): ReactNode {
  return (
    <div className={styles.meter}>
      <ProgressBar label={target.metricName} hideLabel value={target.achievementPercent} valueText={formatPercent(target.achievementPercent)} size="sm" tone={paceBarTone(target.pace)} />
    </div>
  );
}
