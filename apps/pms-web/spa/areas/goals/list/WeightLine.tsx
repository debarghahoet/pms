// The weights of the person's goals in the quarter: how much of the 100 is assigned (drafts count), and the way to the
// drafts. `total` is null while loading, and the card keeps its box. The bar carries its figure as text.
import { Card, Link, ProgressBar, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { Muted } from '../components/text.tsx';
import { GOALS } from '../copy.ts';
import { goalsHref, type GoalsSearch } from '../model.ts';
import styles from './list.module.css';

export function WeightLine({ total, search }: { total: number | null; search: GoalsSearch }): ReactNode {
  return (
    <Card padding="sm">
      <div className={styles.weight}>
        <div className={styles.weightBar}>
          {total === null ? (
            <SkeletonBar width="100%" />
          ) : (
            <ProgressBar label={GOALS.tiles.weight} value={total} valueText={GOALS.tiles.weightText(total)} tone={total === 100 ? 'positive' : 'accent'} />
          )}
        </div>
        <Muted>{total === null ? <SkeletonBar width="45%" /> : GOALS.tiles.weightLeft(Math.max(0, 100 - total))}</Muted>
        <Link variant="standalone" href={goalsHref(search, { view: 'drafts', status: undefined, objective: undefined, new: undefined, parent: undefined })}>
          {GOALS.tiles.reviewDrafts}
        </Link>
      </div>
    </Card>
  );
}
