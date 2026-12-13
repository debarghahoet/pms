// One row of the team's attention list: the shared task row (spa/shared/taskRow), the one Home and My tasks draw their items with. A person and one kind
// of thing that needs a look on them: the person's name over what, red when it is overdue, a chevron; the whole row is the link to the person.
// In the eager bundle with the skeleton: keep it small.
import type { ReactNode } from 'react';
import { TASK_GLYPH } from '../../../shared/taskRow/glyphs.ts';
import { TaskRow, TaskRowSkeleton } from '../../../shared/taskRow/TaskRow.tsx';
import type { AttentionRow } from '../route.ts';

/** A row while it loads: the same boxes, with bars where the words will be. */
export const AttentionItemSkeleton = TaskRowSkeleton;

export function AttentionItem({ row }: { row: AttentionRow }): ReactNode {
  return <TaskRow href={row.href} title={row.title} meta={row.meta} glyph={TASK_GLYPH[row.kind]} urgency={row.urgency} />;
}
