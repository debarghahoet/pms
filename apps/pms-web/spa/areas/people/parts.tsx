// Parts the people page, its drawers and its skeleton share, so the loading state stands in the same boxes as the loaded
// one. It is imported by ./skeleton.tsx, so it is in the eager bundle and stays small.
import type { WsPeopleDepartment, WsPeopleRoster, WsPeopleState } from '@pms/contracts/api';
import { Avatar, Button, InlineMessage, Select, SelectItem, SkeletonBar, StatusChip, type StatusTone, SummaryList, TextField, Toolbar } from '@pms/ui';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { CardGrid } from '../../shared/layout.tsx';
import { Kpi } from '../_kit/Kpi.tsx';
import { PEOPLE } from './copy.ts';
import type { PeopleSearch } from './model.ts';
import styles from './people.module.css';

/** A person: an avatar beside their name, and under it, when there is one, a second line. */
export function PersonCell({ name, line }: { name: string; line?: string | null }): ReactNode {
  return (
    <span className={styles.person}>
      <Avatar name={name} size="sm" />
      <span className={styles.words}>
        <span className={styles.name}>{name}</span>
        {line === undefined || line === null || line === '' ? null : <span className={styles.muted}>{line}</span>}
      </span>
    </span>
  );
}

const BAR_WIDTHS = ['55%', '45%', '35%', '30%', '60%', '35%', '40%', '50%'] as const;

/**
 * A person's details while they are read (the drawer, and the person's page before its load ends): the loaded body's
 * head and the same rows, by the same terms, with a bar where each value will be, so nothing moves when they arrive.
 */
export function PersonBodySkeleton({ admin }: { admin: boolean }): ReactNode {
  const words = PEOPLE.details;
  const terms = [words.department, words.manager, words.reports, ...(admin ? [words.state, words.email, words.employment, words.joined, words.invitation] : [])];
  return (
    <div className={styles.details} aria-busy="true">
      <div className={styles.head}>
        <Avatar name="" size="lg" />
        <span className={styles.headText}>
          <SkeletonBar width="40%" />
        </span>
      </div>
      <SummaryList items={terms.map((term, index) => ({ term, value: <SkeletonBar width={BAR_WIDTHS[index] ?? '50%'} /> }))} />
    </div>
  );
}

const STATE_TONE: Readonly<Record<WsPeopleState, StatusTone>> = { invited: 'info', active: 'positive', deactivated: 'neutral' };
const STATE_ICON = { invited: 'info', active: 'check-circle', deactivated: 'circle-slash' } as const;

/** A person's state as a chip: always a word, the tone and the shape only support it. */
export function StateChip({ state }: { state: WsPeopleState }): ReactNode {
  return (
    <StatusChip tone={STATE_TONE[state]} icon={STATE_ICON[state]}>
      {PEOPLE.admin.states[state]}
    </StatusChip>
  );
}

export interface PagerProps {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}

/** The range shown and the two buttons that move it. A control high even with one page, so the table's end never moves. */
export function Pager({ page, pageSize, total, onPage }: PagerProps): ReactNode {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const last = Math.max(1, Math.ceil(total / pageSize));
  const rangeId = useId();
  // nothing to page: the box stays, a control high, so the list's end does not move when the first rows arrive
  if (total === 0) return <div className={styles.pager} />;
  return (
    <nav className={styles.pager} aria-label={PEOPLE.pager.label}>
      {/* the range is also why a button is off: on the first page, there is no earlier one */}
      <span id={rangeId}>{PEOPLE.pager.shown(from, to, total)}</span>
      <span className={styles.pagerButtons}>
        <Button size="sm" {...(page <= 1 ? { disabledReasonId: rangeId } : {})} onPress={() => onPage(page - 1)}>
          {PEOPLE.pager.previous}
        </Button>
        <Button size="sm" {...(page >= last ? { disabledReasonId: rangeId } : {})} onPress={() => onPage(page + 1)}>
          {PEOPLE.pager.next}
        </Button>
      </span>
    </nav>
  );
}

/** A list that could not be read: the words and the button, in a box as tall as the list's skeleton. */
export function ListFailed({ onRetry }: { onRetry: () => void }): ReactNode {
  return (
    <div className={styles.listState}>
      <InlineMessage
        variant="error"
        actions={
          <Button size="sm" onPress={onRetry}>
            {PEOPLE.tryAgain}
          </Button>
        }
      >
        {PEOPLE.failed}
      </InlineMessage>
    </div>
  );
}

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
  departments: readonly { readonly id: string; readonly name: string }[];
  onChange: (patch: { q?: string | undefined; department?: string | undefined; state?: WsPeopleState | undefined }) => void;
  /** The row's end: the list's own actions. */
  end?: ReactNode;
  /** A guided tour's landmark on the search field, which is the page's one thing to do when nobody there can add people. */
  searchTour?: string | undefined;
}

/** How long the typing must pause before the address changes (and so the list is read again). */
export const SEARCH_DELAY_MS = 250;

/**
 * The search, the department and (for the admin table) the state, in the row above a list. What is typed shows at once;
 * the address follows after a pause, so the list is read once for a word and not once for each letter.
 */
export function FilterBar({ label, q, department, state, showState = false, departments, onChange, end, searchTour }: FilterBarProps): ReactNode {
  const [text, setText] = useState(q);
  const latest = useRef(onChange); // the page's `onChange` is new on each render: the timer calls the latest, and is not restarted by it
  latest.current = onChange;
  // what the address was last set to from here, so only a change from elsewhere (Clear filters, Back) replaces what is
  // typed: a letter typed while the address settles is never taken back
  const sent = useRef(q);
  useEffect(() => {
    if (q === sent.current) return;
    sent.current = q;
    setText(q);
  }, [q]);
  useEffect(() => {
    const wanted = text.trim();
    if (wanted === sent.current) return undefined;
    const timer = setTimeout(() => {
      sent.current = wanted;
      latest.current({ q: wanted === '' ? undefined : wanted });
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const departmentItems = [{ id: ALL, name: PEOPLE.filters.allDepartments }, ...departments];
  const stateItems = [{ id: ALL, name: PEOPLE.filters.allStates }, ...WS_STATES.map((id) => ({ id, name: PEOPLE.admin.states[id] }))];
  return (
    <Toolbar aria-label={label} end={end}>
      <div className={styles.search} data-tour={searchTour}>
        {/* the directory matches names only; the admin table, which shows addresses, matches those too */}
        <TextField type="search" label={showState ? PEOPLE.filters.searchAdmin : PEOPLE.filters.search} value={text} onChange={setText} />
      </div>
      <div className={styles.filter}>
        <Select<{ id: string; name: string }>
          label={PEOPLE.filters.department}
          items={departmentItems}
          value={department ?? ALL}
          onChange={(key) => onChange({ department: key === null || key === ALL ? undefined : String(key) })}
        >
          {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
        </Select>
      </div>
      {showState ? (
        <div className={styles.filter}>
          <Select<{ id: string; name: string }>
            label={PEOPLE.filters.state}
            items={stateItems}
            value={state ?? ALL}
            onChange={(key) => onChange({ state: key === null || key === ALL ? undefined : WS_STATES.find((id) => id === key) })}
          >
            {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
          </Select>
        </div>
      ) : null}
    </Toolbar>
  );
}

const WS_STATES = ['invited', 'active', 'deactivated'] as const satisfies readonly WsPeopleState[];

/** The page's address with some keys changed (undefined drops a key): for links, which open in a new tab too. */
export function hrefWith(search: PeopleSearch, patch: Partial<PeopleSearch>): string {
  const merged: Record<string, unknown> = { ...search, ...patch };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) if (value !== undefined && value !== '') params.set(key, String(value));
  const text = params.toString();
  return text === '' ? '/people' : `/people?${text}`;
}

/**
 * The figures above an administrator's views: how many people are active, how many invited and not yet in, how many
 * departments there are and how many people have left. Each opens the list behind it. `roster` and `departments` are
 * undefined while they load, and the tiles keep their boxes.
 */
export function Tiles({ roster, departments, search }: { roster: WsPeopleRoster | undefined; departments: readonly WsPeopleDepartment[] | undefined; search: PeopleSearch }): ReactNode {
  const counts = roster?.counts;
  const loading = counts === undefined;
  const all = counts?.all ?? 0;
  const link = (state: WsPeopleState): string => hrefWith(search, { view: 'admin', state, person: undefined, page: undefined, q: undefined, department: undefined });
  const largest = [...(departments ?? [])].sort((a, b) => b.peopleCount - a.peopleCount)[0];
  return (
    <CardGrid columns={4} dense>
      <Kpi
        label={PEOPLE.admin.tiles.active.label}
        value={counts?.active ?? 0}
        unit={loading ? '' : PEOPLE.admin.tiles.of(all)}
        tone={counts !== undefined && counts.active > 0 ? 'positive' : 'neutral'}
        loading={loading}
        meter={{ value: all === 0 ? 0 : ((counts?.active ?? 0) / all) * 100, label: PEOPLE.admin.tiles.active.label, tone: 'positive' }}
        helper={PEOPLE.admin.tiles.active.helper(all === 0 ? 0 : Math.round(((counts?.active ?? 0) / all) * 100))}
        href={link('active')}
        linkText={PEOPLE.admin.tiles.active.see}
      />
      <Kpi
        label={PEOPLE.admin.tiles.invited.label}
        value={counts?.invited ?? 0}
        unit={loading ? '' : PEOPLE.admin.tiles.of(all)}
        tone={counts !== undefined && counts.invited > 0 ? 'warning' : 'neutral'}
        loading={loading}
        helper={counts !== undefined && counts.invited === 0 ? PEOPLE.admin.tiles.invited.none : PEOPLE.admin.tiles.invited.helper}
        href={link('invited')}
        linkText={PEOPLE.admin.tiles.invited.see}
      />
      <Kpi
        label={PEOPLE.admin.tiles.departments.label}
        value={departments?.length ?? 0}
        loading={departments === undefined}
        helper={largest === undefined ? PEOPLE.admin.tiles.departments.none : PEOPLE.admin.tiles.departments.largest(largest.name, largest.peopleCount)}
        href={hrefWith({}, { view: 'departments' })}
        linkText={PEOPLE.admin.tiles.departments.see}
      />
      <Kpi
        label={PEOPLE.admin.tiles.deactivated.label}
        value={counts?.deactivated ?? 0}
        unit={loading ? '' : PEOPLE.admin.tiles.of(all)}
        loading={loading}
        helper={PEOPLE.admin.tiles.deactivated.helper}
        href={link('deactivated')}
        linkText={PEOPLE.admin.tiles.deactivated.see}
      />
    </CardGrid>
  );
}
