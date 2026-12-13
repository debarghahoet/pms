// "Goals by status", the one look on Team and Insights: the kit's bar list (label, a thin bar, the count at the right), each bar in
// the colour of its status from the state map, so On track is green here as on its chip. One component with one set of props, so
// the two screens cannot drift apart.
import { BarList } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatCount } from '../../format.ts';
import { stateTone } from './stateTone.ts';

export interface GoalStatusBarsProps {
  /** The open goals in each status. */
  counts: { onTrack: number; atRisk: number; offTrack: number };
  /** Each status in words. */
  labels: { on_track: string; at_risk: string; off_track: string };
  /** Names the list for a screen reader ("Active goals by status"). */
  label: string;
}

export function GoalStatusBars({ counts, labels, label }: GoalStatusBarsProps): ReactNode {
  return (
    <BarList
      aria-label={label}
      format={formatCount}
      rows={[
        { id: 'on_track', label: labels.on_track, value: counts.onTrack, family: stateTone('progress', 'on_track') },
        { id: 'at_risk', label: labels.at_risk, value: counts.atRisk, family: stateTone('progress', 'at_risk') },
        { id: 'off_track', label: labels.off_track, value: counts.offTrack, family: stateTone('progress', 'off_track') },
      ]}
    />
  );
}
