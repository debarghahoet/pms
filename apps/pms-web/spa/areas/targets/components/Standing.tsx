// What a target has achieved against its goal, with the two bars that compare it with the time gone: on a card and at the
// head of the drawer. `StandingSkeleton` draws the same boxes while the data is on its way.
import type { WsTarget } from '@pms/contracts/api';
import { ProgressBar, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { istToday } from '../../../format.ts';
import { TARGETS } from '../copy.ts';
import { formatActual, paceBarTone, periodEnded, targetWords } from '../model.ts';
import styles from './components.module.css';

export function Standing({ target }: { target: WsTarget }): ReactNode {
  const ended = target.state === 'active' && periodEnded(target, istToday());
  return (
    <>
      <div className={styles.figures}>
        <span className={styles.actual}>{formatActual(target)}</span>
        <span className={styles.of}>{targetWords(target)}</span>
      </div>
      <div className={styles.bars}>
        <ProgressBar label={TARGETS.card.achievement} value={target.achievementPercent} valueText={TARGETS.card.achievementText(target.achievementPercent)} tone={paceBarTone(target.pace)} />
        <ProgressBar label={TARGETS.card.elapsed} value={target.elapsedPercent} valueText={ended ? TARGETS.card.ended : TARGETS.card.elapsedText(target.elapsedPercent)} size="sm" tone="neutral" />
      </div>
    </>
  );
}

/** The same figures and bars, empty, in the same boxes. */
export function StandingSkeleton(): ReactNode {
  return (
    <>
      <div className={styles.figures}>
        <SkeletonBar width="40%" />
      </div>
      <div className={styles.bars}>
        <ProgressBar label={TARGETS.card.achievement} value={0} valueText="" />
        <ProgressBar label={TARGETS.card.elapsed} value={0} valueText="" size="sm" tone="neutral" />
      </div>
    </>
  );
}
