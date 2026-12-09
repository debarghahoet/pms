// A target as a card (My targets). With `target={null}` the card is its own skeleton: the same boxes, with bars where the
// words will be (docs/dev/workspace-ui.md, "Loading and empty states"), so ./skeleton.tsx imports it.
import type { WsTarget } from '@pms/contracts/api';
import { Button, Card, SkeletonBar, Sparkline } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate, istToday } from '../../../format.ts';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { StatusChips } from '../components/StatusChips.tsx';
import { StatusRow } from '../components/StatusRow.tsx';
import { Standing, StandingSkeleton } from '../components/Standing.tsx';
import { Muted } from '../components/text.tsx';
import { TARGETS } from '../copy.ts';
import { periodWords, takesEntries } from '../model.ts';
import styles from './list.module.css';

export interface TargetCardProps {
  /** The target, or null for the card's skeleton. */
  target: WsTarget | null;
  /** Where the card opens the target's details. */
  href?: string;
  /** Adds an entry to this target: a dialog opened by the page. Absent while loading. */
  onAddEntry?: () => void;
  viewOnly?: boolean;
}

/** One of my targets: its period, what has been achieved against the target, two bars (achievement, time gone) and its status. */
export function TargetCard({ target, href, onAddEntry, viewOnly = false }: TargetCardProps): ReactNode {
  if (target === null) {
    return (
      <Card heading={<SkeletonBar width="55%" />} description={<SkeletonBar width="75%" />} footer={<span className={styles.footer}><SkeletonBar width="30%" /></span>}>
        <div className={styles.body}>
          <StandingSkeleton />
          <StatusRow>
            <SkeletonBar width="30%" />
            <Sparkline values={[]} label={TARGETS.card.noEntries} />
          </StatusRow>
        </div>
      </Card>
    );
  }
  return (
    <Card
      variant="interactive"
      heading={target.metricName}
      href={href ?? '/targets'}
      description={periodWords(target)}
      footer={
        <div className={styles.footer}>
          <Muted>{target.lastEntryOn === null ? TARGETS.card.noEntries : TARGETS.card.lastEntry(formatDate(target.lastEntryOn, { dense: true }))}</Muted>
          {onAddEntry && takesEntries(target, istToday()) ? (
            // every card has one: the name says which target it adds to, and starts with the words on the button
            <Button size="sm" aria-label={TARGETS.card.addEntryFor(target.metricName)} onPress={onAddEntry} {...viewOnlyProps(viewOnly)}>
              {TARGETS.addEntry}
            </Button>
          ) : null}
        </div>
      }
    >
      <div className={styles.body}>
        <Standing target={target} />
        <StatusRow>
          <StatusChips target={target} />
          <Sparkline values={target.trend.map((value) => value / 1000)} label={TARGETS.card.trend(target.metricName)} tone={target.pace === 'behind' ? 'warning' : 'accent'} />
        </StatusRow>
      </div>
    </Card>
  );
}
