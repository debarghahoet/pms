// Parts the page and its skeleton share, so the loading state stands in the same boxes as the loaded one: the four
// headline figures, the filters above a list, and a person's cell. Imported by ./skeleton.tsx, so it stays small.
import { Avatar, cx, Link, Select, SelectItem, StatTile, Toolbar } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { CardGrid } from '../../shared/layout.tsx';
import { TARGETS } from './copy.ts';
import { type Headline, targetsHref, type TargetsPaceFilter, type TargetsSearch } from './model.ts';
import styles from './targets.module.css';

/**
 * The four figures above a list: how many are on track, behind and due for an entry, each as a share of all, with the way to
 * the targets behind it, and the average achievement against the average share of the period gone. `figures` is null
 * while loading, and the tiles keep their boxes.
 */
export function Tiles({ figures, search }: { figures: Headline | null; search: TargetsSearch }): ReactNode {
  const loading = figures === null;
  const total = figures?.total ?? 0;
  // with no targets there is nothing for a link to show: say so in its place, in the same line
  const show = (pace: TargetsPaceFilter): ReactNode =>
    total === 0 && !loading ? (
      TARGETS.tiles.noTargets
    ) : (
      <Link variant="standalone" href={targetsHref(search, { pace, target: undefined, do: undefined })}>
        {TARGETS.tiles.show}
      </Link>
    );
  return (
    <CardGrid columns={4} dense>
      <StatTile label={TARGETS.tiles.onTrack} value={figures?.onTrack ?? 0} countUp unit={TARGETS.tiles.ofTotal(total)} helper={show('on_track')} loading={loading} />
      <StatTile label={TARGETS.tiles.behind} value={figures?.behind ?? 0} countUp unit={TARGETS.tiles.ofTotal(total)} helper={show('behind')} tone={figures !== null && figures.behind > 0 ? 'warning' : 'neutral'} loading={loading} />
      <StatTile label={TARGETS.tiles.due} value={figures?.due ?? 0} countUp unit={TARGETS.tiles.ofTotal(total)} helper={show('due')} loading={loading} />
      <StatTile
        label={TARGETS.tiles.average}
        value={figures?.averageAchievement ?? 0}
        countUp
        unit="%"
        helper={total === 0 && !loading ? TARGETS.tiles.noTargets : TARGETS.tiles.averageVs(figures?.averageElapsed ?? 0)}
        loading={loading}
      />
    </CardGrid>
  );
}

const SCOPES = [
  { id: 'current', name: TARGETS.scope.current },
  { id: 'past', name: TARGETS.scope.past },
  { id: 'archived', name: TARGETS.scope.archived },
] as const;

const PACES = [
  { id: 'all', name: TARGETS.filters.allPaces },
  { id: 'on_track', name: TARGETS.filters.onTrack },
  { id: 'behind', name: TARGETS.filters.behind },
  { id: 'due', name: TARGETS.filters.due },
] as const;

export interface TargetFiltersProps {
  search: TargetsSearch;
  /** The departments an admin may filter by. */
  departments: readonly { readonly id: string; readonly name: string }[];
  /** An admin on the team view has the department filter: known before the list is, so the toolbar does not change when it arrives. */
  showDepartment: boolean;
}

/** The scope, the status and, for an admin on the team view, the department: all in the URL. */
export function TargetFilters({ search, departments, showDepartment }: TargetFiltersProps): ReactNode {
  const router = useRouter();
  const go = (change: Partial<TargetsSearch>): void => void router.navigate({ href: targetsHref(search, { target: undefined, do: undefined, ...change }) });
  const options = [{ id: 'all', name: TARGETS.filters.allDepartments }, ...departments];
  return (
    <Toolbar aria-label={TARGETS.filters.label}>
      <Select<{ id: string; name: string }>
        className={cx(styles.filter)}
        label={TARGETS.scope.label}
        items={SCOPES}
        value={search.scope ?? 'current'}
        onChange={(key) => go({ scope: key === 'past' || key === 'archived' ? key : undefined, pace: undefined })}
      >
        {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
      </Select>
      <Select<{ id: string; name: string }>
        className={cx(styles.filter)}
        label={TARGETS.filters.pace}
        items={PACES}
        value={search.pace ?? 'all'}
        onChange={(key) => go({ pace: key === 'on_track' || key === 'behind' || key === 'due' ? key : undefined })}
      >
        {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
      </Select>
      {showDepartment ? (
        <Select<{ id: string; name: string }>
          className={cx(styles.filter)}
          label={TARGETS.filters.department}
          items={options}
          value={search.dept ?? 'all'}
          onChange={(key) => go({ dept: key === 'all' || key === null ? undefined : String(key) })}
        >
          {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
        </Select>
      ) : null}
    </Toolbar>
  );
}

/** A person as the team table names them: an avatar beside their name and designation. */
export function PersonCell({ name, designation }: { name: string; designation: string | null }): ReactNode {
  return (
    <span className={styles.person}>
      <Avatar name={name} size="sm" />
      <span className={styles.words}>
        <span className={styles.name}>{name}</span>
        {designation === null ? null : <span className={styles.muted}>{designation}</span>}
      </span>
    </span>
  );
}

/** The team table's columns, without their cells: the loaded table adds them, the skeleton leaves them empty. */
export const TEAM_COLUMNS = [
  { id: 'person', header: TARGETS.team.columns.person, width: '22%' },
  { id: 'target', header: TARGETS.team.columns.target, width: '18%' },
  { id: 'achievement', header: TARGETS.team.columns.achievement, width: '14%' },
  { id: 'status', header: TARGETS.team.columns.status, width: '14%' },
  { id: 'actual', header: TARGETS.team.columns.actual, width: '14%', align: 'end' },
  { id: 'last', header: TARGETS.team.columns.last, width: '10%' },
  { id: 'actions', header: TARGETS.team.columns.actions, width: '8%', align: 'end', hideHeader: true },
] as const;
