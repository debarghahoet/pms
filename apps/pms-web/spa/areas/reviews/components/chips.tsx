// The stage and grade chips: one look for a cycle's stage and a grade on every reviews screen.
import type { WsReviewBand, WsReviewState } from '@pms/contracts/api';
import { StatusChip } from '@pms/ui';
import type { ReactNode } from 'react';
import { StateChip } from '../../../shared/status/StateChip.tsx';
import { REVIEWS } from '../copy.ts';
import { Muted } from './layout.tsx';

/** A cycle's stage, always in words, with the colour and shape of its family. */
export function StageChip({ state }: { state: WsReviewState }): ReactNode {
  return (
    <StateChip kind="reviewCycle" state={state}>
      {REVIEWS.stage[state]}
    </StateChip>
  );
}

function BandChip({ band, children }: { band: WsReviewBand | null | undefined; children: ReactNode }): ReactNode {
  return band === null || band === undefined ? <StatusChip>{children}</StatusChip> : <StateChip kind="gradeBand" state={band}>{children}</StateChip>;
}

/**
 * A grade for a table: the first word of its name ("Meets") on one line that never wraps, in the family of its performance band.
 * The whole name is the chip's tooltip, and the word is what says it: the colour only echoes it.
 */
export function GradeTag({ label, band }: { label: string | null; band?: WsReviewBand | null }): ReactNode {
  if (label === null) return <Muted>{REVIEWS.noGrade}</Muted>;
  return (
    <span title={label}>
      <BandChip band={band}>{label.split(/\s+/)[0] ?? label}</BandChip>
    </span>
  );
}

/** A grade by its label, in the family of its performance band when the band is known. */
export function GradeChip({ label, band }: { label: string | null; band?: WsReviewBand | null }): ReactNode {
  if (label === null) return <Muted>{REVIEWS.noGrade}</Muted>;
  return <BandChip band={band}>{label}</BandChip>;
}
