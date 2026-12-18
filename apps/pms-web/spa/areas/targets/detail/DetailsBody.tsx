// The details a target's drawer opens on: who it is for and where it stands, its definition, its entries and its changes.
// With `target={null}` it is its own skeleton, in the same boxes, named by the row the list already had.
import type { WsTarget, WsTargetChange, WsTargetEntry } from '@pms/contracts/api';
import { Link, SkeletonBar, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { PersonCell } from '../components/PersonCell.tsx';
import { Standing, StandingSkeleton } from '../components/Standing.tsx';
import { StatusChips } from '../components/StatusChips.tsx';
import { StatusRow } from '../components/StatusRow.tsx';
import { TARGETS } from '../copy.ts';
import { formatValue, periodWords } from '../model.ts';
import { ChangesSection } from './ChangesSection.tsx';
import styles from './detail.module.css';
import { EntriesSection } from './EntriesSection.tsx';

export interface DetailsBodyProps {
  /** The loaded target, or null while the drawer's own read is on its way. */
  target: WsTarget | null;
  /** The row the list already has for this target: it names the person before the read arrives. */
  summary: WsTarget | undefined;
  entries: readonly WsTargetEntry[];
  changes: readonly WsTargetChange[];
}

/** The definition's terms and their values; a value is undefined until the target has arrived. */
function definition(target: WsTarget | null, goal: WsTarget['goal']): readonly (readonly [string, ReactNode])[] {
  const read = (from: (loaded: WsTarget) => string): string | undefined => (target === null ? undefined : from(target));
  return [
    [TARGETS.details.period, read(periodWords)],
    [TARGETS.details.target, read((loaded) => formatValue(loaded.unit, loaded.targetValue))],
    [TARGETS.details.direction, read((loaded) => TARGETS.direction[loaded.direction])],
    [TARGETS.details.aggregation, read((loaded) => TARGETS.aggregation[loaded.aggregation])],
    [TARGETS.details.cadence, read((loaded) => TARGETS.cadence[loaded.cadence])],
    [TARGETS.details.setBy, target?.setBy.displayName],
    // the goal it counts toward, which opens in the Goals drawer; a target with none has no such fact (the list row says which before the read arrives)
    ...(goal === null ? [] : ([[TARGETS.details.countsToward, target === null ? undefined : <Link key={goal.id} variant="standalone" href={`/goals?objective=${goal.id}`}>{goal.title}</Link>]] as const)),
  ];
}

export function DetailsBody({ target, summary, entries, changes }: DetailsBodyProps): ReactNode {
  const shown = target ?? summary;
  return (
    <div className={styles.drawer}>
      <div className={styles.block}>
        <StatusRow>
          {shown ? <PersonCell name={shown.subject.displayName} designation={shown.subject.designation} size="md" /> : <SkeletonBar width="45%" />}
          {target ? <StatusChips target={target} /> : null}
        </StatusRow>
        {target ? <Standing target={target} /> : <StandingSkeleton />}
      </div>
      <SummaryList items={definition(target, shown?.goal ?? null).map(([term, value]) => ({ term, value: value ?? <SkeletonBar width="50%" /> }))} />
      <EntriesSection target={target} entries={entries} />
      {target ? <ChangesSection changes={changes} /> : null}
    </div>
  );
}
