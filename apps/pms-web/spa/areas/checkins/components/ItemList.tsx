// The action items' read view (09 W-04): shape, text, then the state, and the owner while it's open.
import type { ActionItem } from '@pms/contracts/api';
import { Icon, type IconName } from '@pms/ui';
import type { ReactNode } from 'react';
import checkins from '../checkins.module.css';
import { ITEM_STATES, RECORD } from '../copy.ts';
import type { ItemState } from '../model.ts';
import styles from './parts.module.css';

const ITEM_ICONS = { done: 'check', open: 'circle', dropped: 'dash' } as const satisfies Record<ItemState, IconName>;

export function ItemList({ items, owner }: { items: readonly ActionItem[]; owner: (item: ActionItem) => string }): ReactNode {
  if (items.length === 0) return <p className={checkins.muted}>{RECORD.noActions}</p>;
  return (
    // an explicit role: Safari drops a list's semantics when its markers are hidden
    <ul className={styles.items} role="list">
      {items.map((item) => (
        <li key={item.id}>
          <Icon name={ITEM_ICONS[item.state]} />
          <span className={checkins.plain}>
            {item.text} ({item.state === 'open' ? `${ITEM_STATES.open} · ${owner(item)}` : ITEM_STATES[item.state]})
          </span>
        </li>
      ))}
    </ul>
  );
}
