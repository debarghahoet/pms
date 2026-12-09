// The three states of a tab's read in the drawer: bars in the panel's own box while it loads, a sentence with "Try again"
// when it failed, and the content once it is there.
import { Button, InlineMessage, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { GOALS } from '../copy.ts';
import styles from './detail.module.css';

export interface PanelStateProps {
  read: { isPending: boolean; isError: boolean; refetch: () => unknown };
  /** What failed, in the panel's words: "The updates couldn't be loaded." */
  failed: string;
  children: ReactNode;
}

export function PanelState({ read, failed, children }: PanelStateProps): ReactNode {
  if (read.isError) {
    return (
      <InlineMessage
        variant="error"
        actions={
          <Button size="sm" onPress={() => void read.refetch()}>
            {GOALS.tryAgain}
          </Button>
        }
      >
        {failed}
      </InlineMessage>
    );
  }
  if (read.isPending) {
    return (
      <div className={styles.loadingBlock} aria-busy="true">
        <SkeletonBar width="60%" />
        <SkeletonBar width="90%" />
        <SkeletonBar width="75%" />
      </div>
    );
  }
  return children;
}
