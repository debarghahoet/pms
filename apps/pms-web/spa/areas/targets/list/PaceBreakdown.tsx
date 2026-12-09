import type { WsTarget } from '@pms/contracts/api';
import { BarChart } from '@pms/ui';
import type { ReactNode } from 'react';
import { MoreOptions } from '../../_kit/parts.tsx';
import { TARGETS } from '../copy.ts';

/**
 * The targets by pace as one stacked bar, behind a disclosure so the list stays on the first screen. The bar's words
 * (`summary`) say what it shows. While the read is on its way the same disclosure holds `PaceBreakdownSkeleton` (the chart
 * stays out of the first bundle, which the loading page is in).
 */
export function PaceBreakdown({ targets }: { targets: readonly WsTarget[] }): ReactNode {
  const count = (pace: WsTarget['pace']): number => targets.filter((target) => target.pace === pace).length;
  return (
    <MoreOptions label={TARGETS.breakdown.title}>
      <BarChart
        label={TARGETS.breakdown.title}
        variant="stacked"
        data={[
          { label: TARGETS.pace.ahead, value: count('ahead'), tone: 'positive' },
          { label: TARGETS.pace.on_pace, value: count('on_pace'), tone: 'accent' },
          { label: TARGETS.pace.behind, value: count('behind'), tone: 'warning' },
          { label: TARGETS.pace.notStarted, value: count(null), tone: 'neutral' },
        ]}
        summary={TARGETS.breakdown.summary(count('ahead') + count('on_pace'), targets.length)}
        emptyText={TARGETS.noTargetsShort}
      />
    </MoreOptions>
  );
}
