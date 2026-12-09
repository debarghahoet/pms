// A goal named in the drawer, which opens it in place of this one. A button, not a link: the move replaces the history
// entry, so Close and Back still close the drawer.
import { Button, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import styles from './detail.module.css';

export function HopButton({ id, onHop, children }: { id: string; onHop: (id: string) => void; children: ReactNode }): ReactNode {
  return (
    <Button variant="quiet" size="sm" className={cx(styles.hop)} onPress={() => onHop(id)}>
      {children}
    </Button>
  );
}
