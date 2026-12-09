// The row of filters above the figures: the department always (so the row is the same height whatever the answer, and
// the skeleton draws it before the departments are known), and the sort and its order on the People tab.
import { cx, Select, SelectItem, Toolbar } from '@pms/ui';
import type { ReactNode } from 'react';
import { INSIGHTS, type InsightsSort, type InsightsTab } from '../../copy.ts';
import { type InsightsSearch, SORTS } from '../../search.ts';
import styles from './filters.module.css';

interface Option {
  id: string;
  name: string;
}

const ORDERS: readonly Option[] = [
  { id: 'asc', name: INSIGHTS.filters.ascending },
  { id: 'desc', name: INSIGHTS.filters.descending },
];
const SORT_OPTIONS: readonly Option[] = SORTS.map((id) => ({ id, name: INSIGHTS.people.sorts[id] }));

export interface InsightsFiltersProps {
  tab: InsightsTab;
  /** The departments to choose from; empty while loading. */
  departments: readonly Option[];
  /** The chosen department, when it is one of `departments`. */
  department: string | undefined;
  sort: InsightsSort | undefined;
  dir: 'asc' | 'desc' | undefined;
  /** What a choice changes; left out by the skeleton, whose controls hold still. */
  onChange?: (change: Partial<InsightsSearch>) => void;
}

export function InsightsFilters({ tab, departments, department, sort, dir, onChange }: InsightsFiltersProps): ReactNode {
  const choices: Option[] = [{ id: 'all', name: INSIGHTS.filters.allDepartments }, ...departments];
  const chosen = department !== undefined && departments.some((d) => d.id === department) ? department : 'all';
  return (
    <Toolbar aria-label={INSIGHTS.filters.label}>
      <Select<Option>
        className={cx(styles.filter)}
        label={INSIGHTS.filters.department}
        items={choices}
        value={chosen}
        onChange={(key) => onChange?.({ department: key === null || key === 'all' ? undefined : String(key) })}
      >
        {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
      </Select>
      {tab === 'people' ? (
        <>
          <Select<Option>
            className={cx(styles.filter)}
            label={INSIGHTS.filters.sortBy}
            items={SORT_OPTIONS}
            value={sort ?? 'name'}
            onChange={(key) => onChange?.({ sort: SORTS.find((one) => one === key) ?? undefined })}
          >
            {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
          </Select>
          <Select<Option>
            className={cx(styles.filter)}
            label={INSIGHTS.filters.order}
            items={ORDERS}
            value={dir ?? 'asc'}
            onChange={(key) => onChange?.({ dir: key === 'desc' ? 'desc' : key === 'asc' ? 'asc' : undefined })}
          >
            {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
          </Select>
        </>
      ) : null}
    </Toolbar>
  );
}
