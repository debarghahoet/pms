import type { WsInsightsReviewStage } from '@pms/contracts/api';
import type { StatusTone } from '@pms/ui';

/** A review stage's chip tone, the same in the table and the person's drawer. */
export const STAGE_TONE: Record<WsInsightsReviewStage, StatusTone> = {
  awaiting_self: 'neutral',
  awaiting_manager: 'neutral',
  in_calibration: 'info',
  published: 'positive',
  acknowledged: 'positive',
};
