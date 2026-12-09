// The quarter and the status, in the URL: a change reads the list again, and Back returns to the one before.
import { Toolbar } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Choice } from '../components/Choice.tsx';
import { GOALS } from '../copy.ts';
import { goalsHref, type GoalsSearch } from '../model.ts';
import { asStatusFilter, periodOptions, STATUS_FILTER_OPTIONS } from '../options.ts';
import styles from './list.module.css';

export interface FiltersProps {
  search: GoalsSearch;
  /** The quarter the list shows. */
  period: string;
  /** The quarters to offer. */
  periods: readonly string[];
}

export function Filters({ search, period, periods }: FiltersProps): ReactNode {
  const router = useRouter();
  const go = (change: Partial<GoalsSearch>): void => void router.navigate({ href: goalsHref(search, { objective: undefined, new: undefined, parent: undefined, ...change }) });
  return (
    <Toolbar aria-label={GOALS.filters.label}>
      <Choice className={styles.filter} label={GOALS.filters.period} options={periodOptions(periods, period)} value={period} onChange={(key) => go({ period: key })} />
      <Choice className={styles.filter} label={GOALS.filters.status} options={STATUS_FILTER_OPTIONS} value={search.status ?? 'all'} onChange={(key) => go({ status: asStatusFilter(key) })} />
    </Toolbar>
  );
}
