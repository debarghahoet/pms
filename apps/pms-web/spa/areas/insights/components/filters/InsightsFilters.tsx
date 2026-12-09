// The toolbar above the figures, one row: who the figures cover, said once, at the start (muted words), and at the end, in one row, the
// People tab's search (its label inside) and the department as a compact, searchable select with its label inside. The row is the same height whatever the answer, and the skeleton draws it
// before the departments are known. The order of the People table is chosen in its column headers, so it has no control here.
import type { ReactNode } from 'react';
import { FilterSelect, SearchField, SkeletonBar, Toolbar } from '@pms/ui';
import { INSIGHTS } from '../../copy.ts';
import type { InsightsSearch } from '../../search.ts';
import styles from './filters.module.css';

interface Option {
  id: string;
  name: string;
}

export interface InsightsFiltersProps {
  /** Who the figures cover: words, or bars while they load. */
  scope: ReactNode;
  /** The departments to choose from; empty while loading. */
  departments: readonly Option[];
  /** The chosen department, when it is one of `departments`. */
  department: string | undefined;
  /** The People tab's search; left out on the overview, which has none. */
  search?: { text: string; onChange: (text: string) => void };
  /** What a choice changes; left out by the skeleton, whose controls hold still. */
  onChange?: (change: Partial<InsightsSearch>) => void;
}

export function InsightsFilters({ scope, departments, department, search, onChange }: InsightsFiltersProps): ReactNode {
  const chosen = department !== undefined && departments.some((d) => d.id === department) ? department : undefined;
  return (
    <Toolbar
      aria-label={INSIGHTS.filters.label}
      start={<p className={styles.scope}>{scope}</p>}
      end={
        <>
          {search === undefined ? null : <SearchField label={INSIGHTS.filters.search} value={search.text} onChange={search.onChange} />}
          <FilterSelect
            label={INSIGHTS.filters.department}
            allLabel={INSIGHTS.filters.allDepartments}
            options={departments}
            value={chosen}
            onChange={(id) => onChange?.({ department: id })}
            searchable
            labels={INSIGHTS.filters.departmentSearch}
          />
        </>
      }
    />
  );
}

/** The scope line's stand-in while the figures load: a bar over the words' own width, so the row holds the same boxes. */
export function ScopeLoading(): ReactNode {
  return (
    <span className={styles.hold}>
      <span className={styles.hidden} aria-hidden="true">
        {INSIGHTS.scope(100, null)}
      </span>
      <SkeletonBar width="60%" />
    </span>
  );
}
