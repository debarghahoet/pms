import { SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { MoreOptions } from '../../_kit/parts.tsx';
import { TARGETS } from '../copy.ts';

/** The breakdown's disclosure while the targets load: the same closed box, with a bar where the chart will be. */
export function PaceBreakdownSkeleton(): ReactNode {
  return (
    <MoreOptions label={TARGETS.breakdown.title}>
      <SkeletonBar width="100%" />
    </MoreOptions>
  );
}
