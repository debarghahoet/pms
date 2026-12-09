// 09 §3.5's chip for a shared check-in: the kit's StatusChip, shape and word, and the meaning for screen readers.
import type { ReactNode } from 'react';
import { StateChip } from '../../../shared/status/StateChip.tsx';
import { SUBMITTED_CHIP } from '../copy.ts';
import styles from '../checkins.module.css';

export function SubmittedChip(): ReactNode {
  return (
    <StateChip kind="checkin" state="submitted">
      <span aria-hidden="true">{SUBMITTED_CHIP.word}</span>
      <span className={styles.visuallyHidden}>{SUBMITTED_CHIP.means}</span>
    </StateChip>
  );
}
