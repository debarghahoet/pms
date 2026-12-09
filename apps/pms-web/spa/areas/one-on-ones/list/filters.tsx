// The toolbar above a list, one row: the filters at its end, each a compact chip with its label inside ("Owner: Me"). The skeleton
// shows them with the URL's values and no `onChange`, so the card below does not move when it arrives.
import { Toolbar } from '@pms/ui';
import type { ReactNode } from 'react';
import { FilterChip } from '../../_kit/FilterChip.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import type { ActionOwner, ActionState, EveryoneWhen } from '../model.ts';

const none = (): void => undefined;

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
  const owners = [
    { id: 'me', name: words.owner.me },
    { id: 'them', name: words.owner.them },
    { id: 'all', name: words.owner.all },
  ];
  const states = [
    { id: 'open', name: words.state.open },
    { id: 'done', name: words.state.done },
    { id: 'all', name: words.state.all },
  ];
  const nameOf = (list: readonly { id: string; name: string }[], id: string): string => list.find((option) => option.id === id)?.name ?? '';
  return (
    <Toolbar
      aria-label={words.filtersLabel}
      end={
        <>
          <FilterChip label={words.owner.label} value={nameOf(owners, owner)} icon="user" options={owners} onChange={onChange === undefined ? none : (id) => onChange({ owner: id === 'them' || id === 'all' ? id : 'me' })} />
          <FilterChip label={words.state.label} value={nameOf(states, state)} icon="filter" options={states} onChange={onChange === undefined ? none : (id) => onChange({ state: id === 'done' || id === 'all' ? id : 'open' })} />
        </>
      }
    />
  );
}

/** The tab of everyone's meetings: which meetings. */
export function EveryoneFilters({ when, onChange }: { when: EveryoneWhen; onChange?: (when: EveryoneWhen) => void }): ReactNode {
  const words = ONE_ON_ONES.list;
  const options = [
    { id: 'upcoming', name: words.when.upcoming },
    { id: 'past', name: words.when.past },
  ];
  return (
    <Toolbar
      aria-label={words.filtersLabel}
      end={<FilterChip label={words.when.label} value={options.find((option) => option.id === when)?.name ?? ''} icon="calendar" options={options} onChange={onChange === undefined ? none : (id) => onChange(id === 'past' ? 'past' : 'upcoming')} />}
    />
  );
}
