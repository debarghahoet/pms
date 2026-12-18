// The columns of the table of my self feedback. Apart from the tab so the page's skeleton draws the same columns without its code.
import { type PilotSelfFeedback, pilotLevelLabel } from '@pms/contracts/api';
import type { DataTableColumn } from '@pms/ui';
import { formatEventDate } from '../../format.ts';
import { SELF_FEEDBACK as COPY } from './copy.ts';

export const MINE_COLUMNS: DataTableColumn<PilotSelfFeedback>[] = [
  { id: 'when', header: COPY.list.when, cell: (row) => (row.submittedAt === null ? '' : formatEventDate(row.submittedAt)) },
  { id: 'askedBy', header: COPY.list.askedBy, cell: (row) => row.requestedBy?.displayName ?? COPY.list.unasked },
  { id: 'rating', header: COPY.list.rating, cell: (row) => (row.level === null ? '' : pilotLevelLabel(row.level)) },
  { id: 'reply', header: COPY.list.reply, cell: (row) => (row.reply === null ? COPY.list.notReplied : COPY.list.replied) },
];
