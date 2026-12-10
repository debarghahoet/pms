// The toolbar above a list: the list's own actions at the start, and at the end, in one row, the search (its label inside), then the
// department (searchable) and, for the admin table, the state, each a compact select with its label inside ("Department: All").
// What is typed shows at once; the address follows after a pause.
import { WS_PEOPLE_STATE, type WsPeopleState } from '@pms/contracts/api';
import { FilterSelect, SearchField, Toolbar } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import type { Choice } from '../model.ts';
import { useSearchText } from './useSearchText.ts';

export interface FilterBarProps {
  /** Names the row for assistive technology. */
  label: string;
  q: string;
  department: string | undefined;
  /** The admin table's state filter; leave out for the directory, which has none. */
  state?: WsPeopleState | undefined;
  showState?: boolean;
  departments: readonly Choice[];
  onChange: (patch: { q?: string | undefined; department?: string | undefined; state?: WsPeopleState | undefined }) => void;
  /** The row's start: the list's own actions. */
  actions?: ReactNode;
  /** A guided tour's landmark on the search field, which is the page's one thing to do when nobody there can add people. */
  searchTour?: string | undefined;
}

export function FilterBar({ label, q, department, state, showState = false, departments, onChange, actions, searchTour }: FilterBarProps): ReactNode {
  const [text, setText] = useSearchText(q, (wanted) => onChange({ q: wanted }));
  const stateOptions = WS_PEOPLE_STATE.map((id) => ({ id, name: PEOPLE.admin.states[id] }));
  return (
    <Toolbar
      aria-label={label}
      start={actions}
      end={
        <>
          <SearchField label={showState ? PEOPLE.filters.searchAdmin : PEOPLE.filters.search} value={text} onChange={setText} {...(searchTour === undefined ? {} : { tour: searchTour })} />
          <FilterSelect
            label={PEOPLE.filters.department}
            allLabel={PEOPLE.filters.allDepartments}
            options={departments}
            value={department}
            onChange={(id) => onChange({ department: id })}
            searchable
            labels={PEOPLE.filters.departmentSearch}
          />
          {showState ? (
            <FilterSelect
              label={PEOPLE.filters.state}
              allLabel={PEOPLE.filters.allStates}
              options={stateOptions}
              value={state}
              onChange={(id) => onChange({ state: WS_PEOPLE_STATE.find((candidate) => candidate === id) })}
            />
          ) : null}
        </>
      }
    />
  );
}
