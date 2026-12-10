// The stage and grade chips: one look for a cycle's stage and a grade on every reviews screen.
import type { WsReviewState } from '@pms/contracts/api';
import { StatusChip } from '@pms/ui';
import type { ReactNode } from 'react';
import { StateChip } from '../../../shared/status/StateChip.tsx';
import { REVIEWS } from '../copy.ts';
import { type GradeTier, shortGrade } from '../model.ts';
import { Muted } from './layout.tsx';

/** A cycle's stage, always in words, with the colour and shape of its family. */
export function StageChip({ state }: { state: WsReviewState }): ReactNode {
  return (
    <StateChip kind="reviewCycle" state={state}>
      {REVIEWS.stage[state]}
    </StateChip>
  );
}

function TierChip({ tier, children }: { tier: GradeTier | null | undefined; children: ReactNode }): ReactNode {
  return tier === null || tier === undefined ? <StatusChip>{children}</StatusChip> : <StateChip kind="grade" state={tier}>{children}</StateChip>;
}

/**
 * A grade for a table: its short name ("Meets", "Partially meets") on one line that never wraps, in the family of its place in the scale.
 * The whole name is the chip's tooltip, and the words are what says it: the colour only echoes it.
 */
export function GradeTag({ label, tier }: { label: string | null; tier?: GradeTier | null }): ReactNode {
  if (label === null) return <Muted>{REVIEWS.noGrade}</Muted>;
  return (
    <span title={label}>
      <TierChip tier={tier}>{shortGrade(label)}</TierChip>
    </span>
  );
}

/** A grade by its label, in the family of its place in the scale when that is known. */
export function GradeChip({ label, tier }: { label: string | null; tier?: GradeTier | null }): ReactNode {
  if (label === null) return <Muted>{REVIEWS.noGrade}</Muted>;
  return <TierChip tier={tier}>{label}</TierChip>;
}
