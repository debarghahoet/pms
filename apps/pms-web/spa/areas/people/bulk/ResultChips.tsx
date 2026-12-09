import type { ReactNode } from 'react';
import { StateChip } from '../../../shared/status/StateChip.tsx';
import { Muted } from '../components/text.tsx';
import { PEOPLE } from '../copy.ts';
import styles from './bulk.module.css';
import type { LineResult } from './results.ts';

const managerWords = (manager: Extract<LineResult, { kind: 'added' }>['manager']): string | null => {
  const words = PEOPLE.bulk.result;
  if (manager === 'none') return null;
  if (manager === 'left') return words.managerLeft;
  return manager === 'working' ? words.managerWorking : manager === 'set' ? words.managerSet : manager === 'missing' ? words.managerMissing : words.managerFailed;
};

/** A line's result as chips: always words, with the tone and shape supporting them. */
export function ResultChips({ result }: { result: LineResult }): ReactNode {
  const note = result.kind === 'failed' ? result.reason : result.kind === 'added' ? managerWords(result.manager) : null;
  return (
    <span className={styles.result}>
      <StateChip kind="bulkLine" state={result.kind}>
        {PEOPLE.bulk.result[result.kind]}
      </StateChip>
      {note === null ? null : <Muted>{note}</Muted>}
    </span>
  );
}
