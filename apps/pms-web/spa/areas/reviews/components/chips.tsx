// The stage and grade chips: one look for a cycle's stage and a grade on every reviews screen.
import type { WsReviewBand, WsReviewState } from '@pms/contracts/api';
import { type IconName, StatusChip, type StatusTone } from '@pms/ui';
import type { ReactNode } from 'react';
import { REVIEWS } from '../copy.ts';
import { BAND_TONE } from '../model.ts';
import { Muted } from './layout.tsx';

const STAGE_TONE: Readonly<Record<WsReviewState, StatusTone>> = {
  draft: 'neutral',
  self_review: 'info',
  manager_review: 'info',
  calibration: 'warning',
  published: 'positive',
  closed: 'neutral',
};

const STAGE_ICON = { draft: 'half-circle', self_review: 'circle', manager_review: 'half-circle', calibration: 'filled-circle', published: 'check-circle', closed: 'circle-slash' } as const satisfies Record<WsReviewState, IconName>;

/** A cycle's stage, always in words, with a shape that says how far along it is. */
export function StageChip({ state }: { state: WsReviewState }): ReactNode {
  return (
    <StatusChip tone={STAGE_TONE[state]} icon={STAGE_ICON[state]}>
      {REVIEWS.stage[state]}
    </StatusChip>
  );
}

/** A grade by its label, toned by its performance band when the band is known. */
export function GradeChip({ label, band }: { label: string | null; band?: WsReviewBand | null }): ReactNode {
  if (label === null) return <Muted>{REVIEWS.noGrade}</Muted>;
  return <StatusChip tone={band === null || band === undefined ? 'neutral' : BAND_TONE[band]}>{label}</StatusChip>;
}
