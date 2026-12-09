// The toolbar row under the page header: the status as a filter chip at the start, and the quarter as a PeriodPicker at the end
// (where every page keeps its period). Both are in the URL: a change reads the list again, and Back returns to the one before.
import { PeriodPicker, Toolbar, cx } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { FilterChip } from '../../_kit/FilterChip.tsx';
import { GOALS } from '../copy.ts';
import { goalsHref, type GoalsSearch } from '../model.ts';
import { asStatusFilter, STATUS_FILTER_OPTIONS } from '../options.ts';
import styles from './list.module.css';

export interface FiltersProps {
  search: GoalsSearch;
  /** The quarter the list shows. */
  period: string;
  /** The quarters to offer. */
  periods: readonly string[];
  /** The quarter under way now: the picker's "Current" shortcut goes to it. */
  current?: string | undefined;
}

export function Filters({ search, period, periods, current }: FiltersProps): ReactNode {
  const router = useRouter();
  const go = (change: Partial<GoalsSearch>): void => void router.navigate({ href: goalsHref(search, { objective: undefined, new: undefined, parent: undefined, ...change }) });
  const keys = period === '' || periods.includes(period) ? periods : [...periods, period];
  const status = STATUS_FILTER_OPTIONS.find((option) => option.id === (search.status ?? 'all'))?.name ?? GOALS.filters.allStatuses;
  return (
    <Toolbar
      className={cx(styles.toolbar)}
      aria-label={GOALS.filters.label}
      start={<FilterChip label={GOALS.filters.status} value={status} icon="filter" options={STATUS_FILTER_OPTIONS} onChange={(id) => go({ status: asStatusFilter(id) })} />}
      end={
        <PeriodPicker
          aria-label={GOALS.filters.period}
          value={period}
          onChange={(key) => go({ period: key })}
          periods={keys.map((key) => ({ key, label: GOALS.period(key), year: key.slice(0, 4) }))}
          {...(current === undefined ? {} : { current })}
          valueLabel={period === '' ? '' : GOALS.period(period)}
          labels={GOALS.periodPicker}
        />
      }
    />
  );
}
