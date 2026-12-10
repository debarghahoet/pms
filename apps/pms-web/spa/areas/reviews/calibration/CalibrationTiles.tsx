// The four figures above calibration: the people in the cycle, those with a final grade, those still waiting on their manager's grade,
// and those published. They only read: the distribution beside them counts the people with a grade, a figure no tile repeats (rule 5.3).
import type { WsReviewCalibration } from '@pms/contracts/api';
import { KpiStrip } from '@pms/ui';
import type { ReactNode } from 'react';
import { countTone } from '../../../shared/status/kpiTone.ts';
import { Kpi } from '../../_kit/Kpi.tsx';
import { REVIEWS } from '../copy.ts';

const T = REVIEWS.calibration.tiles;

export type CalibrationPick = 'cycle' | 'graded' | 'proposed' | 'published';

export interface CalibrationTilesProps {
  calibration: WsReviewCalibration;
}

/** The counts the figures show, from the cycle's rows: the person's own review is held back from every one of them. */
export function calibrationCounts(calibration: WsReviewCalibration): Record<CalibrationPick | 'waiting', number> {
  const others = calibration.rows.filter((row) => !row.own);
  const published = calibration.cycle.state === 'published' || calibration.cycle.state === 'closed';
  return {
    cycle: others.length,
    graded: others.filter((row) => row.finalGrade !== null).length,
    proposed: others.filter((row) => row.proposedGrade !== null).length,
    waiting: others.filter((row) => row.proposedGrade === null && row.finalGrade === null).length,
    published: published ? others.filter((row) => row.finalGrade !== null).length : 0,
  };
}

export function CalibrationTiles({ calibration }: CalibrationTilesProps): ReactNode {
  const counts = calibrationCounts(calibration);
  const total = counts.cycle;
  return (
    <KpiStrip aria-label={T.label}>
      <Kpi label={T.inCycle} info={T.inCycleInfo} value={counts.cycle} unit={T.people(counts.cycle)} tone={countTone('neutral', counts.cycle)} helper="" />
      <Kpi label={T.graded} value={counts.graded} unit={T.ofPeople(total)} tone={countTone('neutral', counts.graded)} helper="" />
      <Kpi label={T.waiting} info={T.waitingInfo} value={counts.waiting} unit={T.ofPeople(total)} tone={countTone('neutral', counts.waiting)} helper="" />
      <Kpi label={T.published} value={counts.published} unit={T.ofPeople(total)} tone={countTone('on_track', counts.published)} helper="" />
    </KpiStrip>
  );
}
