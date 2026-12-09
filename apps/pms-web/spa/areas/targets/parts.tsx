// Parts the page and its skeleton share, so the loading state stands in the same boxes as the loaded one: the four
// headline figures, the filters above a list, and a person's cell. Imported by ./skeleton.tsx, so it stays small.
import type { WsTarget } from '@pms/contracts/api';
import { Avatar, BarChart, cx, Delta, Select, SelectItem, SkeletonBar, Toolbar } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { CardGrid } from '../../shared/layout.tsx';
import { Kpi } from '../_kit/Kpi.tsx';
import { MoreOptions } from '../_kit/parts.tsx';
import { TARGETS } from './copy.ts';
import { type Headline, targetsHref, type TargetsPaceFilter, type TargetsSearch } from './model.ts';
import styles from './targets.module.css';

/**
 * The four figures above a list: the average achievement against the share of the period gone, how many targets are on
 * track, behind and due for an entry, each as a share of all, and each a link to the targets behind it. `figures` is null
 * while loading, and the tiles keep their boxes.
 */
export function Tiles({ figures, search }: { figures: Headline | null; search: TargetsSearch }): ReactNode {
  const loading = figures === null;
  const total = figures?.total ?? 0;
  const none = total === 0 && !loading;
  const show = (pace: TargetsPaceFilter, linkText: string): { href: string; linkText: string } | { href?: undefined; linkText?: undefined } =>
    none ? {} : { href: targetsHref(search, { pace, target: undefined, do: undefined }), linkText };
  const share = (n: number): string => (none ? TARGETS.tiles.noTargets : TARGETS.tiles.share(n, total));
  return (
    <CardGrid columns={4} dense>
      <Kpi
        label={TARGETS.tiles.average}
        value={figures?.averageAchievement ?? 0}
        unit="%"
        loading={loading}
        meter={{ value: figures?.averageAchievement ?? 0, label: TARGETS.tiles.average }}
        helper={none ? TARGETS.tiles.noTargets : <Delta value={(figures?.averageAchievement ?? 0) - (figures?.averageElapsed ?? 0)} unit={TARGETS.tiles.points} period={TARGETS.tiles.vsPace(figures?.averageElapsed ?? 0)} />}
        href={none ? undefined : targetsHref(search, { pace: undefined, target: undefined, do: undefined })}
        linkText={TARGETS.tiles.showAll}
      />
      <Kpi label={TARGETS.tiles.onTrack} value={figures?.onTrack ?? 0} unit={TARGETS.tiles.ofTotal(total)} tone={figures !== null && figures.onTrack > 0 ? 'positive' : 'neutral'} helper={share(figures?.onTrack ?? 0)} loading={loading} {...show('on_track', TARGETS.tiles.showOnTrack)} />
      <Kpi label={TARGETS.tiles.behind} value={figures?.behind ?? 0} unit={TARGETS.tiles.ofTotal(total)} tone={figures !== null && figures.behind > 0 ? 'warning' : 'neutral'} helper={share(figures?.behind ?? 0)} loading={loading} {...show('behind', TARGETS.tiles.showBehind)} />
      <Kpi label={TARGETS.tiles.due} value={figures?.due ?? 0} unit={TARGETS.tiles.ofTotal(total)} tone={figures !== null && figures.due > 0 ? 'warning' : 'neutral'} helper={none ? TARGETS.tiles.noTargets : figures?.due === 0 ? TARGETS.tiles.noneDue : TARGETS.tiles.dueWords} loading={loading} {...show('due', TARGETS.tiles.showDue)} />
    </CardGrid>
  );
}

/** The targets by pace as one stacked bar, behind a disclosure so the list stays on the first screen. */
export function PaceBreakdown({ targets }: { targets: readonly WsTarget[] | null }): ReactNode {
  const count = (pace: WsTarget['pace']): number => (targets ?? []).filter((target) => target.pace === pace).length;
  return (
    <MoreOptions label={TARGETS.breakdown.show}>
      {targets === null ? (
        <SkeletonBar width="100%" />
      ) : (
        <BarChart
          label={TARGETS.breakdown.title}
          variant="stacked"
          data={[
            { label: TARGETS.pace.ahead, value: count('ahead'), tone: 'positive' },
            { label: TARGETS.pace.on_pace, value: count('on_pace'), tone: 'accent' },
            { label: TARGETS.pace.behind, value: count('behind'), tone: 'warning' },
            { label: TARGETS.pace.notStarted, value: count(null), tone: 'neutral' },
          ]}
          summary={TARGETS.breakdown.summary(count('ahead') + count('on_pace'), targets.length)}
          emptyText={TARGETS.noTargetsShort}
        />
      )}
    </MoreOptions>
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
  { id: 'person', header: TARGETS.team.columns.person, width: '20%' },
  { id: 'target', header: TARGETS.team.columns.target, width: '17%' },
  { id: 'achievement', header: TARGETS.team.columns.achievement, width: '12%' },
  { id: 'status', header: TARGETS.team.columns.status, width: '14%' },
  { id: 'actual', header: TARGETS.team.columns.actual, width: '13%', align: 'end' },
  { id: 'last', header: TARGETS.team.columns.last, width: '10%' },
  { id: 'actions', header: TARGETS.team.columns.actions, width: '14%', align: 'end', hideHeader: true },
] as const;
