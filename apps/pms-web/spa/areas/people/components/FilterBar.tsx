import { WS_PEOPLE_STATE, type WsPeopleState } from '@pms/contracts/api';
import { Select, SelectItem, TextField, Toolbar } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import type { Choice } from '../model.ts';
import styles from './filters.module.css';
import { useSearchText } from './useSearchText.ts';

/** The id that stands for "all" in a filter's list: a select has no empty choice of its own. */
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

/** A filter's select: "all", then the choices. */
function FilterSelect({ label, all, items, value, onChange }: { label: string; all: string; items: readonly Choice[]; value: string | undefined; onChange: (id: string | undefined) => void }): ReactNode {
  return (
    <div className={styles.filter}>
      <Select<Choice> label={label} items={[{ id: ALL, name: all }, ...items]} value={value ?? ALL} onChange={(key) => onChange(key === null || key === ALL ? undefined : String(key))}>
        {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
      </Select>
    </div>
  );
}

/**
 * The search, the department and (for the admin table) the state, in the row above a list. What is typed shows at once;
 * the address follows after a pause.
 */
export function FilterBar({ label, q, department, state, showState = false, departments, onChange, end, searchTour }: FilterBarProps): ReactNode {
  const [text, setText] = useSearchText(q, (wanted) => onChange({ q: wanted }));
  const states: Choice[] = WS_PEOPLE_STATE.map((id) => ({ id, name: PEOPLE.admin.states[id] }));
  return (
    <Toolbar aria-label={label} end={end}>
      <div className={styles.search} data-tour={searchTour}>
        {/* the directory matches names only; the admin table, which shows addresses, matches those too */}
        <TextField type="search" label={showState ? PEOPLE.filters.searchAdmin : PEOPLE.filters.search} value={text} onChange={setText} />
      </div>
      <FilterSelect label={PEOPLE.filters.department} all={PEOPLE.filters.allDepartments} items={departments} value={department} onChange={(id) => onChange({ department: id })} />
      {showState ? (
        <FilterSelect label={PEOPLE.filters.state} all={PEOPLE.filters.allStates} items={states} value={state} onChange={(id) => onChange({ state: WS_PEOPLE_STATE.find((candidate) => candidate === id) })} />
      ) : null}
    </Toolbar>
  );
}
