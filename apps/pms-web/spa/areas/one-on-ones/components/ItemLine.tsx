// One row of a meeting's talking points or action items: the item's words (a checkbox to tick it, or plain words and a
// state drawn as a mark when it cannot be ticked: a tick for done, an empty circle for open, never a chip on every row), what is known
// about it, and its menu at the end.
import { Checkbox, Icon } from '@pms/ui';
import type { ReactNode } from 'react';
import { ONE_ON_ONES } from '../copy.ts';
import styles from './components.module.css';

export interface ItemLineProps {
  text: string;
  done: boolean;
  /** Ticking is possible: a checkbox. Otherwise the words, with the state as a mark before them. */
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
          <span className={styles.markedRow}>
            <span className={styles.mark} role="img" aria-label={done ? statusWords.done : statusWords.open}>
              <Icon name={done ? 'check' : 'circle'} size="sm" />
            </span>
            <span className={styles.name} data-done={done}>
              {text}
            </span>
            {movedOn ? <span className={styles.muted}>{ONE_ON_ONES.agenda.movedOn}</span> : null}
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
