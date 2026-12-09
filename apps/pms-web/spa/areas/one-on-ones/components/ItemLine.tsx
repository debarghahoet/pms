// One row of a meeting's talking points or action items: the item's words (a checkbox to tick it, or plain words and a
// status chip when it cannot be ticked), what is known about it, and its menu at the end.
import { Checkbox } from '@pms/ui';
import type { ReactNode } from 'react';
import { ONE_ON_ONES } from '../copy.ts';
import styles from './components.module.css';
import { StateChip } from '../../../shared/status/StateChip.tsx';

export interface ItemLineProps {
  text: string;
  done: boolean;
  /** Ticking is possible: a checkbox. Otherwise the words and a chip. */
  live: boolean;
  /** The item has moved on to the next meeting: history here, shown as such. */
  movedOn: boolean;
  onTick: (done: boolean) => void;
  /** The words for the two states, which differ between a talking point and an action item. */
  statusWords: { open: string; done: string };
  /** What is known about it: who, when, what it carries. */
  meta: ReactNode;
  menu: ReactNode;
}

export function ItemLine({ text, done, live, movedOn, onTick, statusWords, meta, menu }: ItemLineProps): ReactNode {
  return (
    <li className={styles.item}>
      <div className={styles.itemMain}>
        {live ? (
          <Checkbox label={text} isSelected={done} onChange={onTick} />
        ) : (
          <span className={styles.cellRow}>
            <span className={styles.name} data-done={done}>
              {text}
            </span>
            {movedOn ? <span className={styles.muted}>{ONE_ON_ONES.agenda.movedOn}</span> : <StateChip kind="meeting" state={done ? 'action_done' : 'action_open'}>{done ? statusWords.done : statusWords.open}</StateChip>}
          </span>
        )}
        <div className={styles.itemMeta} data-plain={!live}>
          {meta}
        </div>
      </div>
      {menu}
    </li>
  );
}
