// The filters above a list: whose action items and which, and which of everyone's meetings. The skeleton shows them
// with the URL's values and no `onChange`, so the table below does not move when it arrives.
import { cx, Select, SelectItem, Toolbar } from '@pms/ui';
import type { ReactNode } from 'react';
import cell from '../components/components.module.css';
import { ONE_ON_ONES } from '../copy.ts';
import type { ActionOwner, ActionState, EveryoneWhen } from '../model.ts';
import styles from './list.module.css';

export function ActionFilters({
  owner,
  state,
  onChange,
}: {
  owner: ActionOwner;
  state: ActionState;
  onChange?: (change: { owner?: ActionOwner; state?: ActionState }) => void;
}): ReactNode {
  const words = ONE_ON_ONES.actions;
  return (
    <Toolbar aria-label={words.filtersLabel}>
      <Select<{ id: ActionOwner; name: string }>
        className={cx(styles.filter)}
        label={words.owner.label}
        items={[
          { id: 'me', name: words.owner.me },
          { id: 'them', name: words.owner.them },
          { id: 'all', name: words.owner.all },
        ]}
        value={owner}
        onChange={(key) => onChange?.({ owner: key === 'them' || key === 'all' ? key : 'me' })}
      >
        {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
      </Select>
      <Select<{ id: ActionState; name: string }>
        className={cx(styles.filter)}
        label={words.state.label}
        items={[
          { id: 'open', name: words.state.open },
          { id: 'done', name: words.state.done },
          { id: 'all', name: words.state.all },
        ]}
        value={state}
        onChange={(key) => onChange?.({ state: key === 'done' || key === 'all' ? key : 'open' })}
      >
        {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
      </Select>
    </Toolbar>
  );
}

/** The tab of everyone's meetings: which meetings, and the line that says what an administrator sees of them. */
export function EveryoneFilters({ when, onChange }: { when: EveryoneWhen; onChange?: (when: EveryoneWhen) => void }): ReactNode {
  const words = ONE_ON_ONES.list;
  return (
    <>
      <Toolbar aria-label={words.filtersLabel}>
        <Select<{ id: EveryoneWhen; name: string }>
          className={cx(styles.filter)}
          label={words.when.label}
          items={[
            { id: 'upcoming', name: words.when.upcoming },
            { id: 'past', name: words.when.past },
          ]}
          value={when}
          onChange={(key) => onChange?.(key === 'past' ? 'past' : 'upcoming')}
        >
          {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
        </Select>
      </Toolbar>
      <p className={cell.muted}>{words.everyoneNote}</p>
    </>
  );
}
