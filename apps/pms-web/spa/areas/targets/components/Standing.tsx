// What a target has achieved against its goal: the figure, the achievement beside it and ONE bar whose tick marks where the
// pace says it should be. On a card and at the head of the drawer; `trend` is the card's small sparkline, drawn beside the
// achievement. `StandingSkeleton` draws the same boxes while the data is on its way.
import type { WsTarget } from '@pms/contracts/api';
import { ProgressBar, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { istToday } from '../../../format.ts';
import { TARGETS } from '../copy.ts';
import { formatActual, formatPercent, paceBarTone, periodEnded, targetWords } from '../model.ts';
import styles from './components.module.css';

export function Standing({ target, trend }: { target: WsTarget; trend?: ReactNode }): ReactNode {
  const ended = target.state === 'active' && periodEnded(target, istToday());
  return (
    <div className={styles.standing}>
      <div className={styles.figures}>
        <span className={styles.value}>
          <span className={styles.actual}>{formatActual(target)}</span>
          <span className={styles.of}>{targetWords(target)}</span>
        </span>
        <span className={styles.end}>
          {trend === undefined ? null : <span className={styles.trend}>{trend}</span>}
          <span className={styles.percent}>{formatPercent(target.achievementPercent)}</span>
        </span>
      </div>
      <ProgressBar
        label={TARGETS.card.achievement}
        hideLabel
        hideValue
        value={target.achievementPercent}
        tick={target.elapsedPercent}
        valueText={ended ? TARGETS.card.paceEnded(target.achievementPercent) : TARGETS.card.paceText(target.achievementPercent, target.elapsedPercent)}
        tone={paceBarTone(target.pace)}
      />
    </div>
  );
}

/** The same figures and bar, empty, in the same boxes: `trend` is the sparkline's empty box on a card. */
export function StandingSkeleton({ trend }: { trend?: ReactNode }): ReactNode {
  return (
    <div className={styles.standing}>
      <div className={styles.figures}>
        <span className={styles.value}>
          <SkeletonBar width="40%" />
        </span>
        <span className={styles.end}>{trend === undefined ? null : <span className={styles.trend}>{trend}</span>}</span>
      </div>
      <ProgressBar label={TARGETS.card.achievement} hideLabel hideValue value={0} valueText="" />
    </div>
  );
}
