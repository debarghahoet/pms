// The toolbar above the figures, one row: who the figures cover, said once, at the start (muted words), and the department as a
// compact filter chip with its label inside at the end. The row is the same height whatever the answer, and the skeleton draws it
// before the departments are known. The order of the People table is chosen in its column headers, so it has no control here.
import type { ReactNode } from 'react';
import { Toolbar } from '@pms/ui';
import { FilterChip } from '../../../_kit/FilterChip.tsx';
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
  /** What a choice changes; left out by the skeleton, whose controls hold still. */
  onChange?: (change: Partial<InsightsSearch>) => void;
}

export function InsightsFilters({ scope, departments, department, onChange }: InsightsFiltersProps): ReactNode {
  const choices: Option[] = [{ id: 'all', name: INSIGHTS.filters.allDepartments }, ...departments];
  const chosen = department !== undefined && departments.some((d) => d.id === department) ? department : 'all';
  const name = choices.find((choice) => choice.id === chosen)?.name ?? INSIGHTS.filters.allDepartments;
  return (
    <Toolbar
      aria-label={INSIGHTS.filters.label}
      start={<p className={styles.scope}>{scope}</p>}
      end={<FilterChip label={INSIGHTS.filters.department} value={name} icon="building" options={choices} onChange={(id) => onChange?.({ department: id === 'all' ? undefined : id })} />}
    />
  );
}
