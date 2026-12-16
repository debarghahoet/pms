// A target as a card (My targets): its name and ONE status chip, the figure with its achievement, one bar with the pace tick,
// and a footer with the last entry and a quiet button to add one. With `target={null}` the card is its own skeleton: the same
// boxes, with bars where the words will be (docs/dev/workspace-ui.md, "Loading and empty states"), so ./skeleton.tsx imports it.
import type { WsTarget } from '@pms/contracts/api';
import { Button, Card, Icon, SkeletonBar, Sparkline } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate, istToday } from '../../../format.ts';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { PaceChip } from '../components/StatusChips.tsx';
import { Standing, StandingSkeleton } from '../components/Standing.tsx';
import { TARGETS } from '../copy.ts';
import { paceBarTone, periodWords, takesEntries } from '../model.ts';
import styles from './list.module.css';

export interface TargetCardProps {
  /** The target, or null for the card's skeleton. */
  target: WsTarget | null;
  /** Where the card opens the target's details. */
  href?: string;
  /** Adds an entry to this target: a dialog opened by the page. Absent while loading. */
  onAddEntry?: () => void;
  /** The card's period differs from the one the toolbar states, so the card says its own. */
  showPeriod?: boolean;
  viewOnly?: boolean;
}

export function TargetCard({ target, href, onAddEntry, showPeriod = false, viewOnly = false }: TargetCardProps): ReactNode {
  if (target === null) {
    return (
      <Card heading={<SkeletonBar width="55%" />} actions={<span className={styles.chipBar}><SkeletonBar width="100%" /></span>} {...(showPeriod ? { description: <SkeletonBar width="60%" /> } : {})} footer={<span className={styles.footer}><SkeletonBar width="30%" /></span>}>
        <StandingSkeleton trend={<Sparkline values={[]} label={TARGETS.card.noEntries} />} />
      </Card>
    );
  }
  const text = target.lastEntryOn === null ? (target.periodTo < istToday() ? TARGETS.card.noEntriesEnded : TARGETS.card.noEntries) : TARGETS.card.lastEntry(formatDate(target.lastEntryOn, { dense: true }));
  return (
    <Card
      variant="interactive"
      heading={target.metricName}
      href={href ?? '/targets'}
      actions={<PaceChip target={target} />}
      {...(showPeriod ? { description: <span className={styles.period}>{periodWords(target)}</span> } : {})}
      footer={
        <div className={styles.footer}>
          <span className={styles.last} {...(target.entryDue ? { 'data-due': '' } : {})}>
            {target.entryDue ? (
              <span role="img" aria-label={TARGETS.entryDue} className={styles.dueMark}>
                <Icon name="clock" size="sm" />
              </span>
            ) : null}
            {text}
          </span>
          {onAddEntry && takesEntries(target, istToday()) ? (
            // every card has one: the name says which target it adds to, and starts with the words of the header's button
            <Button variant="quiet" shape="icon" size="sm" aria-label={TARGETS.card.addEntryFor(target.metricName)} onPress={onAddEntry} {...viewOnlyProps(viewOnly)}>
              <Icon name="plus" size="sm" />
            </Button>
          ) : null}
        </div>
      }
    >
      <Standing target={target} trend={<Sparkline values={target.trend.map((value) => value / 1000)} label={TARGETS.card.trend(target.metricName)} tone={paceBarTone(target.pace)} />} />
    </Card>
  );
}
