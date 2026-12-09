import type { WsTargetScope } from '@pms/contracts/api';
import { Toolbar } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Choice, type Option } from '../components/Choice.tsx';
import { TARGETS } from '../copy.ts';
import { targetsHref, type TargetsPaceFilter, type TargetsSearch } from '../model.ts';
import styles from './list.module.css';

const SCOPES: readonly Option<WsTargetScope>[] = [
  { id: 'current', name: TARGETS.scope.current },
  { id: 'past', name: TARGETS.scope.past },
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
  /** The departments an admin may filter by. */
  departments: readonly Option<string>[];
  /** An admin on the team view has the department filter: known before the list is, so the toolbar does not change when it arrives. */
  showDepartment: boolean;
}

/** The scope, the status and, for an admin on the team view, the department: all in the URL, so a view can be shared. */
export function TargetFilters({ search, departments, showDepartment }: TargetFiltersProps): ReactNode {
  const router = useRouter();
  const go = (change: Partial<TargetsSearch>): void => void router.navigate({ href: targetsHref(search, { target: undefined, do: undefined, ...change }) });
  const options: readonly Option<string>[] = [{ id: 'all', name: TARGETS.filters.allDepartments }, ...departments];
  return (
    <Toolbar aria-label={TARGETS.filters.label}>
      <Choice
        className={styles.filter}
        label={TARGETS.scope.label}
        options={SCOPES}
        value={search.scope ?? 'current'}
        onChange={(scope) => go({ scope: scope === 'current' ? undefined : scope, pace: undefined })}
      />
      <Choice className={styles.filter} label={TARGETS.filters.pace} options={PACES} value={search.pace ?? 'all'} onChange={(pace) => go({ pace: pace === 'all' ? undefined : pace })} />
      {showDepartment ? (
        <Choice className={styles.filter} label={TARGETS.filters.department} options={options} value={search.dept ?? 'all'} onChange={(dept) => go({ dept: dept === 'all' ? undefined : dept })} />
      ) : null}
    </Toolbar>
  );
}
