// The header's one filled action of an admin's tab, for the skeleton: the loaded tabs' buttons (cycles/CyclesTab.tsx, calibration/CalibrationTab.tsx,
// grades/GradesTab.tsx), inert. A manager's team tab and everyone's own tab have none.
import type { ReactNode } from 'react';
import { SkeletonAction } from '../../shared/layout.tsx';
import { REVIEWS } from './copy.ts';
import type { ReviewsTab } from './model.ts';

export function skeletonAction(tab: ReviewsTab, admin: boolean): ReactNode {
  if (!admin) return undefined;
  if (tab === 'cycles') return <SkeletonAction>{REVIEWS.cycles.create}</SkeletonAction>;
  if (tab === 'calibration') return <SkeletonAction icon="check-circle">{REVIEWS.calibration.publish}</SkeletonAction>;
  if (tab === 'grades') return <SkeletonAction>{REVIEWS.grades.save}</SkeletonAction>;
  return undefined;
}
