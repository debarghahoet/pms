import type { WsTarget } from '@pms/contracts/api';
import { StatusChip } from '@pms/ui';
import type { ReactNode } from 'react';
import { TARGETS } from '../copy.ts';
import { paceChip } from '../model.ts';
import styles from './components.module.css';

/** The pace and, when one is due, the entry nudge, as chips: each has its word and its shape, never colour alone. */
export function StatusChips({ target }: { target: Pick<WsTarget, 'pace' | 'entryDue'> }): ReactNode {
  const pace = paceChip(target.pace);
  return (
    <span className={styles.chips}>
      <StatusChip tone={pace.tone} icon={pace.icon}>
        {pace.label}
      </StatusChip>
      {target.entryDue ? (
        <StatusChip tone="warning" icon="info">
          {TARGETS.entryDue}
        </StatusChip>
      ) : null}
    </span>
  );
}
