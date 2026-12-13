// One task of the list (12 CMP-47): the shared task row (spa/shared/taskRow), the one Home and My team draw their items with, so a task has one look
// wherever it is listed: a bare module glyph (amber when due within two days, red when late), its verb and object over a muted line of what differs from
// row to row and the due date, said once, and a chevron. The link is named by what it shows and described by the whole sentence. A check-in that can't be
// started now (read-only, or viewing as someone) is the same row as words, and says why where the page has the words.
import type { ReactNode } from 'react';
import { TaskRow as SharedTaskRow, TaskRowSkeleton } from '../../../shared/taskRow/TaskRow.tsx';
import type { TaskRowData } from '../model.ts';

export interface TaskRowProps {
  row: TaskRowData;
  /** A check-in not started can be opened (API-012 starts it). False in read-only mode and while viewing as someone. */
  canStart: boolean;
  /** The visible words that say why a check-in can't be started now, when the page has them (the view-only bar). */
  heldReasonId?: string | undefined;
}

/** A row while the list loads: the same boxes, with bars where the words will be. */
export { TaskRowSkeleton };

export function TaskRow({ row, canStart, heldReasonId }: TaskRowProps): ReactNode {
  const opens = canStart || !row.starts;
  return <SharedTaskRow href={opens ? row.href : undefined} title={row.title} meta={row.meta} glyph={row.glyph} urgency={row.urgency} description={row.description} describedBy={opens ? undefined : heldReasonId} />;
}
