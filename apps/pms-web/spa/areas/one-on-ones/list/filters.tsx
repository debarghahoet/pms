// The toolbar above a list, one row: the filters at its end, each a compact select with its label inside ("Owner: Me"). The skeleton
// shows them with the URL's values and no `onChange`, so the card below does not move when it arrives.
import { FilterSelect, SegmentedControl, Toolbar } from '@pms/ui';
import type { ReactNode } from 'react';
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
  ];
  const states = [
    { id: 'open', name: words.state.open },
    { id: 'done', name: words.state.done },
  ];
  return (
    <Toolbar
      aria-label={words.filtersLabel}
      end={
        <>
          <FilterSelect
            label={words.owner.label}
            allLabel={words.owner.all}
            options={owners}
            value={owner === 'all' ? undefined : owner}
            onChange={onChange === undefined ? none : (id) => onChange({ owner: id === 'them' ? 'them' : id === undefined ? 'all' : 'me' })}
          />
          <FilterSelect
            label={words.state.label}
            allLabel={words.state.all}
            options={states}
            value={state === 'all' ? undefined : state}
            onChange={onChange === undefined ? none : (id) => onChange({ state: id === 'done' ? 'done' : id === undefined ? 'all' : 'open' })}
          />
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
      end={<SegmentedControl aria-label={words.when.label} options={options.map((option) => ({ id: option.id, label: option.name }))} value={when} onChange={onChange === undefined ? none : (id) => onChange(id === 'past' ? 'past' : 'upcoming')} />}
    />
  );
}
