// A target as a card (My targets) and the small parts several screens share: the pace chips, the achievement bar. The card
// with `target={null}` is its own skeleton: the same boxes, with bars where the words will be (docs/dev/workspace-ui.md,
// "Loading and empty states"), so ./skeleton.tsx imports it.
import type { WsTarget } from '@pms/contracts/api';
import { Button, Card, ProgressBar, Sparkline, SkeletonBar, StatusChip } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate, istToday } from '../../format.ts';
import { viewOnlyProps } from '../../shared/viewAs/index.ts';
import { TARGETS } from './copy.ts';
import { formatActual, formatPercent, formatValue, paceBarTone, paceChip, periodEnded, takesEntries } from './model.ts';
import styles from './targets.module.css';

/** The pace and, when one is due, the entry nudge, as chips. */
export function StatusChips({ target }: { target: Pick<WsTarget, 'pace' | 'entryDue' | 'state'> }): ReactNode {
  const pace = paceChip(target.pace);
  return (
    <span className={styles.chips}>
      <StatusChip tone={pace.tone} icon={pace.icon}>
        {pace.label}
      </StatusChip>
      {target.entryDue ? <StatusChip tone="warning" icon="info">{TARGETS.entryDue}</StatusChip> : null}
    </span>
  );
}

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
          <div className={styles.figures}>
            <SkeletonBar width="40%" />
          </div>
          <div className={styles.bars}>
            <ProgressBar label={TARGETS.card.achievement} value={0} valueText="" />
            <ProgressBar label={TARGETS.card.elapsed} value={0} valueText="" size="sm" tone="neutral" />
          </div>
          <div className={styles.status}>
            <SkeletonBar width="30%" />
            <Sparkline values={[]} label={TARGETS.card.noEntries} />
          </div>
        </div>
      </Card>
    );
  }
  return (
    <Card
      variant="interactive"
      heading={target.metricName}
      href={href ?? '/targets'}
      description={TARGETS.card.period(target.periodLabel, formatDate(target.periodFrom, { dense: true }), formatDate(target.periodTo, { dense: true }))}
      footer={
        <div className={styles.footer}>
          <span className={styles.muted}>{target.lastEntryOn === null ? TARGETS.card.noEntries : TARGETS.card.lastEntry(formatDate(target.lastEntryOn, { dense: true }))}</span>
          {onAddEntry && takesEntries(target, istToday()) ? (
            <Button size="sm" onPress={onAddEntry} {...viewOnlyProps(viewOnly)}>
              {TARGETS.addEntry}
            </Button>
          ) : null}
        </div>
      }
    >
      <div className={styles.body}>
        <Standing target={target} />
        <div className={styles.status}>
          <StatusChips target={target} />
          <Sparkline values={target.trend.map((value) => value / 1000)} label={TARGETS.card.trend(target.metricName)} tone={target.pace === 'behind' ? 'warning' : 'accent'} />
        </div>
      </div>
    </Card>
  );
}

/** What has been achieved against the target, and the two bars that compare it with the time gone: on a card and in the drawer. */
export function Standing({ target }: { target: WsTarget }): ReactNode {
  const ended = target.state === 'active' && periodEnded(target, istToday());
  return (
    <>
      <div className={styles.figures}>
        <span className={styles.actual}>{formatActual(target)}</span>
        <span className={styles.of}>{TARGETS.card.of(formatValue(target.unit, target.targetValue))}</span>
      </div>
      <div className={styles.bars}>
        <ProgressBar label={TARGETS.card.achievement} value={target.achievementPercent} valueText={TARGETS.card.achievementText(target.achievementPercent)} tone={paceBarTone(target.pace)} />
        <ProgressBar label={TARGETS.card.elapsed} value={target.elapsedPercent} valueText={ended ? TARGETS.card.ended : TARGETS.card.elapsedText(target.elapsedPercent)} size="sm" tone="neutral" />
      </div>
    </>
  );
}

/** The achievement as a bar with its figure, for a table cell. */
export function AchievementMeter({ target }: { target: Pick<WsTarget, 'achievementPercent' | 'pace' | 'metricName'> }): ReactNode {
  return (
    <div className={styles.meter}>
      <ProgressBar label={target.metricName} hideLabel value={target.achievementPercent} valueText={formatPercent(target.achievementPercent)} size="sm" tone={paceBarTone(target.pace)} />
    </div>
  );
}
