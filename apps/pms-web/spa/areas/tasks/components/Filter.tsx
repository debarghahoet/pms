// The toolbar under the page header: which group of tasks to show, as the kit's FilterSelect at the toolbar's end ("Due: All"), kept in the
// address so a view can be shared and Back returns to it.
import { FilterSelect, Toolbar } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { TASKS } from '../copy.ts';
import { GROUP_ORDER, type GroupKey, tasksHref } from '../route.ts';

const OPTIONS = GROUP_ORDER.map((key) => ({ id: key, name: TASKS.filters[key] }));

export function Filter({ due }: { due: GroupKey | undefined }): ReactNode {
  const router = useRouter();
  return (
    <Toolbar
      aria-label={TASKS.card.filterLabel}
      end={
        <FilterSelect
          label={TASKS.filters.label}
          allLabel={TASKS.filters.all}
          options={OPTIONS}
          value={due}
          onChange={(id) => void router.navigate({ href: tasksHref(GROUP_ORDER.find((key) => key === id)) })}
        />
      }
    />
  );
}
