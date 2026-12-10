// The toolbar under the page header, one row: the view switch at the start (a manager's My targets and Team targets, two
// addresses) and at the end the filters as FilterSelects with their labels inside ("Show: Active", "Status: All targets") and
// the quarter as a PeriodPicker, where every page keeps its period. All of it is in the URL, so a view can be shared.
import type { WsTargetScope } from '@pms/contracts/api';
import { FilterSelect, PeriodPicker, SegmentedControl, Toolbar } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import type { Option } from '../components/Choice.tsx';
import { TARGETS } from '../copy.ts';
import { quarterWindow, targetsHref, type TargetsPaceFilter, type TargetsSearch, type TargetsView } from '../model.ts';

/** The scope's choices after "Active", which filters nothing. */
const SCOPES: readonly Option<WsTargetScope>[] = [{ id: 'archived', name: TARGETS.scope.archived }];

/** The pace's choices after "All targets". */
const PACES: readonly Option<TargetsPaceFilter>[] = [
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
          <FilterSelect
            label={TARGETS.scope.label}
            allLabel={TARGETS.scope.current}
            options={SCOPES}
            value={search.scope === 'archived' ? 'archived' : undefined}
            onChange={(id) => go({ scope: id === undefined ? undefined : (id as WsTargetScope), pace: undefined })}
          />
          <FilterSelect
            label={TARGETS.filters.pace}
            allLabel={TARGETS.filters.allPaces}
            options={PACES}
            value={search.pace}
            onChange={(id) => go({ pace: id === undefined ? undefined : (id as TargetsPaceFilter) })}
          />
          {showDepartment ? (
            <FilterSelect
              label={TARGETS.filters.department}
              allLabel={TARGETS.filters.allDepartments}
              options={departments}
              value={search.dept}
              onChange={(id) => go({ dept: id })}
              labels={TARGETS.filters.departmentSearch}
            />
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
