// The toolbar under the page header: which group of tasks to show, as a segmented control of four fixed options, kept in the address
// so a view can be shared and Back returns to it.
import { SegmentedControl, Toolbar } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { TASKS } from '../copy.ts';
import { GROUP_ORDER, type GroupKey, tasksHref } from '../route.ts';

const OPTIONS = [
  { id: 'all', label: TASKS.filters.all },
  ...GROUP_ORDER.map((key) => ({ id: key, label: TASKS.filters[key] })),
];

export function Filter({ due }: { due: GroupKey | undefined }): ReactNode {
  const router = useRouter();
  return (
    <Toolbar
      aria-label={TASKS.card.filterLabel}
      start={<SegmentedControl aria-label={TASKS.card.filterLabel} options={OPTIONS} value={due ?? 'all'} onChange={(id) => void router.navigate({ href: tasksHref(id === 'all' ? undefined : (id as GroupKey)) })} />}
    />
  );
}
