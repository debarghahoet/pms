// My tasks' route facts: the groups, the page's query string and the address of a view. Everything the eager route files
// (./area.ts, ./queries.ts, ./skeleton.tsx) need, and nothing else: no copy, no helpers, no other area.

/** SCR-02's urgency groups, most urgent first. */
export const GROUP_ORDER = ['overdue', 'thisWeek', 'later'] as const;
export type GroupKey = (typeof GROUP_ORDER)[number];

/**
 * The page's query string: the group a figure above the list opens, so a view can be shared and Back returns to it; and `write`, the
 * record a draft check-in is written in, which opens its drawer over the list. Neither is a loader dependency: the list is not read again.
 */
export interface TasksSearch {
  due?: GroupKey | undefined;
  write?: string | undefined;
}

export function tasksSearch(search: Record<string, unknown>): TasksSearch {
  return {
    due: GROUP_ORDER.find((key) => key === search.due),
    write: typeof search.write === 'string' && search.write !== '' ? search.write : undefined,
  };
}

/** The address of the page showing one group, or all of them. */
export const tasksHref = (due?: GroupKey): string => (due === undefined ? '/tasks' : `/tasks?due=${due}`);
