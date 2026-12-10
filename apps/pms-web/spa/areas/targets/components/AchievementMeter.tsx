import type { WsTarget } from '@pms/contracts/api';
import { ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatPercent, paceBarTone } from '../model.ts';
import styles from './components.module.css';

/**
 * The achievement as one bar with its figure, for a table cell: named by the target's metric, with the figure as its text. As on a
 * card, the fill is the achievement, its colour the pace chip's, and a tick marks where the pace says it should be by now.
 */
export function AchievementMeter({ target }: { target: Pick<WsTarget, 'achievementPercent' | 'elapsedPercent' | 'pace' | 'metricName'> }): ReactNode {
  return (
    <div className={styles.meter}>
      <ProgressBar label={target.metricName} hideLabel value={target.achievementPercent} valueText={formatPercent(target.achievementPercent)} size="sm" tone={paceBarTone(target.pace)} tick={target.elapsedPercent} />
    </div>
  );
}
