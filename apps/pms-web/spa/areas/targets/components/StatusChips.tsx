import type { WsTarget } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { StateChip } from '../../../shared/status/StateChip.tsx';
import { TARGETS } from '../copy.ts';
import { paceChip } from '../model.ts';
import styles from './components.module.css';

/** The pace alone, as the one chip of a card: its word and its shape. An entry that is due is said by the card's footer, in amber. */
export function PaceChip({ target }: { target: Pick<WsTarget, 'pace'> }): ReactNode {
  const pace = paceChip(target.pace);
  return (
    <StateChip kind="targetPace" state={pace.state}>
      {pace.label}
    </StateChip>
  );
}

/** The pace and, when one is due, the entry nudge, as chips: each has its word and its shape, never colour alone. */
export function StatusChips({ target }: { target: Pick<WsTarget, 'pace' | 'entryDue'> }): ReactNode {
  return (
    <span className={styles.chips}>
      <PaceChip target={target} />
      {target.entryDue ? (
        <StateChip kind="targetPace" state="entry_due">
          {TARGETS.entryDue}
        </StateChip>
      ) : null}
    </span>
  );
}
