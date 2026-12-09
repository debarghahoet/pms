import { StatusChip } from '@pms/ui';
import type { ReactNode } from 'react';
import { Muted } from '../components/text.tsx';
import { PEOPLE } from '../copy.ts';
import styles from './bulk.module.css';
import { type LineResult, RESULT_TONE } from './results.ts';

const ICON = { added: 'check-circle', failed: 'error', skipped: 'triangle' } as const;

const managerWords = (manager: Extract<LineResult, { kind: 'added' }>['manager']): string | null => {
  const words = PEOPLE.bulk.result;
  if (manager === 'none') return null;
  if (manager === 'left') return words.managerLeft;
  return manager === 'working' ? words.managerWorking : manager === 'set' ? words.managerSet : manager === 'missing' ? words.managerMissing : words.managerFailed;
};

/** A line's result as chips: always words, with the tone and shape supporting them. */
export function ResultChips({ result }: { result: LineResult }): ReactNode {
  const icon = result.kind === 'added' || result.kind === 'failed' || result.kind === 'skipped' ? ICON[result.kind] : undefined;
  const note = result.kind === 'failed' ? result.reason : result.kind === 'added' ? managerWords(result.manager) : null;
  return (
    <span className={styles.result}>
      <StatusChip tone={RESULT_TONE[result.kind]} {...(icon === undefined ? {} : { icon })}>
        {PEOPLE.bulk.result[result.kind]}
      </StatusChip>
      {note === null ? null : <Muted>{note}</Muted>}
    </span>
  );
}
