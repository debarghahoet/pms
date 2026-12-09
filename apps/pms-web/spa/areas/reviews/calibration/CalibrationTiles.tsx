// The three figures above calibration: people with a grade, people without a final grade and people recommended for promotion.
import type { WsReviewCalibration } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { CardGrid } from '../../../shared/layout.tsx';
import { Kpi } from '../../_kit/Kpi.tsx';
import { REVIEWS } from '../copy.ts';
import { percentOf, reviewsHref, type ReviewsSearch } from '../model.ts';

const T = REVIEWS.calibration.tiles;

export interface CalibrationTilesProps {
  calibration: WsReviewCalibration;
  search: ReviewsSearch;
  /** The cycle is in calibration, so final grades can still be set. */
  canPublish: boolean;
}

export function CalibrationTiles({ calibration, search, canPublish }: CalibrationTilesProps): ReactNode {
  const others = calibration.rows.filter((row) => !row.own);
  const promotion = others.filter((row) => row.promotionRecommended).length;
  const { rated, withoutFinal } = calibration;
  return (
    <CardGrid columns={3} dense>
      <Kpi label={T.rated} value={rated} unit={T.ofPeople(others.length)} meter={{ value: percentOf(rated, others.length), label: T.rated }} helper={T.share(percentOf(rated, others.length))} />
      <Kpi
        label={T.withoutFinal}
        value={withoutFinal}
        tone={withoutFinal > 0 && canPublish ? 'warning' : 'neutral'}
        helper={withoutFinal === 0 ? T.allSet : canPublish ? T.toSettle : T.stillToGrade(withoutFinal)}
        {...(withoutFinal === 0 ? {} : { href: reviewsHref({ ...search, tab: 'calibration' }, { show: 'todo' }), linkText: T.show })}
      />
      <Kpi label={T.promotion} value={promotion} unit={T.ofPeople(others.length)} helper={T.share(percentOf(promotion, others.length))} />
    </CardGrid>
  );
}
