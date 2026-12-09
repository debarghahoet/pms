// The goal drawer when it has no goal to show: while it is read (bars in the boxes of the loaded sections, so nothing moves
// on arrival) and when the read failed or the goal is not the person's to see.
import { Button, InlineMessage, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { ApiError } from '../../../apiClient.ts';
import { GOALS } from '../copy.ts';
import styles from './detail.module.css';

export function DrawerSkeleton(): ReactNode {
  return (
    <div className={styles.drawer} aria-busy="true" data-skeleton="shown">
      <div className={styles.loadingBlock}>
        <SkeletonBar width="40%" />
        <SkeletonBar width="85%" />
        <SkeletonBar width="70%" />
        <SkeletonBar width="60%" />
      </div>
      <div className={styles.loadingBlock}>
        <SkeletonBar width="100%" />
        <SkeletonBar width="90%" />
        <SkeletonBar width="95%" />
      </div>
    </div>
  );
}

/** A read that failed in the drawer: "not available" for a goal that is gone or not theirs, else a failure with Try again. */
export function MissingOrFailed({ error, onRetry }: { error: unknown; onRetry: () => void }): ReactNode {
  const gone = error instanceof ApiError && error.kind === 'rejected' && (error.code === 'NOT_FOUND' || error.code === 'FORBIDDEN');
  return gone ? (
    <InlineMessage variant="info">{GOALS.drawer.missing}</InlineMessage>
  ) : (
    <InlineMessage
      variant="error"
      actions={
        <Button size="sm" onPress={onRetry}>
          {GOALS.tryAgain}
        </Button>
      }
    >
      {GOALS.drawer.failed}
    </InlineMessage>
  );
}
