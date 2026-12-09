// The toolbar under the page header, one row: the view switch at the start (a manager's My targets and Team targets, two
// addresses) and at the end the filters as compact chips with their labels inside ("Show: Active", "Status: All targets") and
// the quarter as a PeriodPicker, where every page keeps its period. All of it is in the URL, so a view can be shared.
import type { WsTargetScope } from '@pms/contracts/api';
import { PeriodPicker, SegmentedControl, Toolbar } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { FilterChip } from '../../_kit/FilterChip.tsx';
import type { Option } from '../components/Choice.tsx';
import { TARGETS } from '../copy.ts';
import { quarterWindow, targetsHref, type TargetsPaceFilter, type TargetsSearch, type TargetsView } from '../model.ts';

const SCOPES: readonly Option<WsTargetScope>[] = [
  { id: 'current', name: TARGETS.scope.current },
  { id: 'archived', name: TARGETS.scope.archived },
];

const PACES: readonly Option<'all' | TargetsPaceFilter>[] = [
  { id: 'all', name: TARGETS.filters.allPaces },
  { id: 'on_track', name: TARGETS.filters.onTrack },
  { id: 'behind', name: TARGETS.filters.behind },
  { id: 'due', name: TARGETS.filters.due },
];

export interface TargetFiltersProps {
  search: TargetsSearch;
  /** A manager has the two views; everyone else has the one, and no switch. */
  manager: boolean;
  view: TargetsView;
  /** The departments an admin may filter by. */
  departments: readonly Option<string>[];
  /** An admin on the team view has the department filter: known before the list is, so the toolbar does not change when it arrives. */
  showDepartment: boolean;
  /** The quarter the list shows, and the one under way now (the picker's "Current" shortcut goes to it). */
  period: string;
  currentPeriod: string;
  /** Today, for the quarters the picker offers. */
  today: string;
}

/** The view, the scope, the status and, for an admin on the team view, the department. */
export function TargetFilters({ search, manager, view, departments, showDepartment, period, currentPeriod, today }: TargetFiltersProps): ReactNode {
  const router = useRouter();
  const go = (change: Partial<TargetsSearch>): void => void router.navigate({ href: targetsHref(search, { target: undefined, do: undefined, ...change }) });
  const options: readonly Option<string>[] = [{ id: 'all', name: TARGETS.filters.allDepartments }, ...departments];
  const name = <T extends string>(list: readonly Option<T>[], id: T): string => list.find((option) => option.id === id)?.name ?? '';
  const scope = search.scope ?? 'current';
  const quarters = quarterWindow(today);
  const keys = quarters.includes(period) ? quarters : [...quarters, period].sort();
  return (
    <Toolbar
      aria-label={TARGETS.filters.label}
      start={
        manager ? (
          <SegmentedControl
            aria-label={TARGETS.views.label}
            value={view}
            onChange={(next) => void router.navigate({ href: targetsHref({}, next === 'team' ? { view: 'team' } : {}) })}
            options={[
              { id: 'mine', label: TARGETS.views.mine },
              { id: 'team', label: TARGETS.views.team },
            ]}
          />
        ) : undefined
      }
      end={
        <>
          <FilterChip
            label={TARGETS.scope.label}
            value={name(SCOPES, scope)}
            icon="eye"
            options={SCOPES}
            onChange={(id) => go({ scope: id === 'current' ? undefined : (id as WsTargetScope), pace: undefined })}
          />
          <FilterChip
            label={TARGETS.filters.pace}
            value={name(PACES, search.pace ?? 'all')}
            icon="filter"
            options={PACES}
            onChange={(id) => go({ pace: id === 'all' ? undefined : (id as TargetsPaceFilter) })}
          />
          {showDepartment ? (
            <FilterChip label={TARGETS.filters.department} value={name(options, search.dept ?? 'all')} icon="building" options={options} onChange={(id) => go({ dept: id === 'all' ? undefined : id })} />
          ) : null}
          <PeriodPicker
            aria-label={TARGETS.period.label}
            value={period}
            onChange={(key) => go({ period: key === currentPeriod ? undefined : key })}
            periods={keys.map((key) => ({ key, label: TARGETS.period.name(key), year: key.slice(0, 4) }))}
            current={currentPeriod}
            valueLabel={TARGETS.period.name(period)}
            labels={TARGETS.periodPicker}
          />
        </>
      }
    />
  );
}
