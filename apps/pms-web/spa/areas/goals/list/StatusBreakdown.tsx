// The goals by status as one stacked bar, behind a disclosure so the list stays on the first screen. The bar has its own
// text sentence for a screen reader (the chart's `summary`).
import type { WsOkrList } from '@pms/contracts/api';
import { BarChart, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { MoreOptions } from '../../_kit/parts.tsx';
import { GOALS } from '../copy.ts';

export function StatusBreakdown({ summary }: { summary: WsOkrList['summary'] | null }): ReactNode {
  // loading keeps the closed disclosure's row; the chart is not drawn until there are figures
  return (
    <MoreOptions label={GOALS.breakdown.show}>
      {summary === null ? (
        <SkeletonBar width="100%" />
      ) : (
        <BarChart
          label={GOALS.breakdown.title}
          variant="stacked"
          data={[
            { label: GOALS.statuses.on_track, value: summary.onTrack, tone: 'positive' },
            { label: GOALS.statuses.at_risk, value: summary.atRisk, tone: 'warning' },
            { label: GOALS.statuses.off_track, value: summary.offTrack, tone: 'danger' },
          ]}
          summary={GOALS.breakdown.summary(summary.onTrack, summary.total)}
        />
      )}
    </MoreOptions>
  );
}
