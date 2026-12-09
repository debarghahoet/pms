// The toolbar above a list, one row: the search, then the department and (for the admin table) the state as compact chips with
// their labels inside ("Department: All"); the list's own actions at the end. What is typed shows at once; the address follows
// after a pause.
import { WS_PEOPLE_STATE, type WsPeopleState } from '@pms/contracts/api';
import { cx, TextField, Toolbar } from '@pms/ui';
import type { ReactNode } from 'react';
import { FilterChip } from '../../_kit/FilterChip.tsx';
import { PEOPLE } from '../copy.ts';
import type { Choice } from '../model.ts';
import styles from './filters.module.css';
import { useSearchText } from './useSearchText.ts';

/** The id that stands for "all" in a filter's list: a menu has no empty choice of its own. */
const ALL = 'all';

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
  /** The row's end: the list's own actions. */
  end?: ReactNode;
  /** A guided tour's landmark on the search field, which is the page's one thing to do when nobody there can add people. */
  searchTour?: string | undefined;
}

export function FilterBar({ label, q, department, state, showState = false, departments, onChange, end, searchTour }: FilterBarProps): ReactNode {
  const [text, setText] = useSearchText(q, (wanted) => onChange({ q: wanted }));
  const departmentOptions: Choice[] = [{ id: ALL, name: PEOPLE.filters.allDepartments }, ...departments];
  const stateOptions: Choice[] = [{ id: ALL, name: PEOPLE.filters.allStates }, ...WS_PEOPLE_STATE.map((id) => ({ id, name: PEOPLE.admin.states[id] }))];
  const nameOf = (options: readonly Choice[], id: string | undefined): string => options.find((option) => option.id === (id ?? ALL))?.name ?? PEOPLE.filters.allDepartments;
  return (
    <Toolbar
      aria-label={label}
      className={cx(styles.toolbar)}
      start={
        <>
          <div className={styles.search} data-tour={searchTour}>
            {/* ADOPT: SearchField, a compact search with its label inside */}
            <TextField type="search" className={cx(styles.searchField)} label={showState ? PEOPLE.filters.searchAdmin : PEOPLE.filters.search} value={text} onChange={setText} />
          </div>
          <FilterChip label={PEOPLE.filters.department} value={nameOf(departmentOptions, department)} icon="building" options={departmentOptions} onChange={(id) => onChange({ department: id === ALL ? undefined : id })} />
          {showState ? (
            <FilterChip
              label={PEOPLE.filters.state}
              value={nameOf(stateOptions, state)}
              icon="filter"
              options={stateOptions}
              onChange={(id) => onChange({ state: WS_PEOPLE_STATE.find((candidate) => candidate === id) })}
            />
          ) : null}
        </>
      }
      end={end}
    />
  );
}
