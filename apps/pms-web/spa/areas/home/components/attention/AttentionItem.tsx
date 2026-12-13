// One row of Home's attention list: the shared task row (spa/shared/taskRow), the same one My tasks and My team draw their items with, so an item
// has one look wherever it is listed. In the eager bundle with the skeleton, which ../../area.ts imports: keep it small.
import type { ReactNode } from 'react';
import { TASK_GLYPH } from '../../../../shared/taskRow/glyphs.ts';
import { TaskRow, TaskRowSkeleton } from '../../../../shared/taskRow/TaskRow.tsx';
import type { AttentionRow } from '../../route.ts';

/** A row while it loads: the same boxes, with bars where the words will be. */
export const AttentionItemSkeleton = TaskRowSkeleton;

export function AttentionItem({ row }: { row: AttentionRow }): ReactNode {
  return <TaskRow href={row.href} title={row.title} meta={row.meta} glyph={TASK_GLYPH[row.kind]} urgency={row.urgency} />;
}
