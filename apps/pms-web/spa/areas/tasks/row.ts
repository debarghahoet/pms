// One row of My tasks, as both kinds of item make it: API-007's check-ins (model.ts) and the workspace's attention items
// (attention.ts). Its own file, so those two modules can share it without importing each other.
import type { IconName } from '@pms/ui';

export type Urgency = 'soon' | 'overdue';

/** One row of the list, worked out from the task: its words, how urgent it is, and the whole sentence a screen reader gets with the link. */
export interface TaskRowData {
  key: string;
  href: string;
  title: string;
  /** Under the title: what differs from row to row, then the due date, said once. */
  meta: string;
  /** Past its date, or due within two days: it colours the row's glyph red or amber (as Home's), and no word at the row's end repeats the date. */
  urgency: Urgency | undefined;
  /** The row's glyph: the module the task belongs to (`TASK_GLYPH`), as on Home. Where it stands is in the words. */
  glyph: IconName;
  /** Where it stands, for a screen reader: "Not started", "Draft", "To acknowledge". */
  glyphLabel: string;
  /** The link's description: its state, its context and its due sentence, in full. */
  description: string;
  /** A check-in not started: a write the PMS may refuse (read-only, view-only). */
  starts: boolean;
}
