import type { WsTarget, WsTargetEntry } from '@pms/contracts/api';
import { DataTable, type DataTableColumn } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate, istToday } from '../../../format.ts';
import { TARGETS } from '../copy.ts';
import { formatValue } from '../model.ts';
import { Block } from './Block.tsx';

/** The target's entries, newest first, as a table. `target` is null while the drawer's own read is on its way: the table shows its skeleton rows. */
export function EntriesSection({ target, entries }: { target: WsTarget | null; entries: readonly WsTargetEntry[] }): ReactNode {
  const columns: DataTableColumn<WsTargetEntry>[] = [
    { id: 'date', header: TARGETS.details.entryDate, width: '22%', cell: (row) => formatDate(row.entryOn, { dense: true }) },
    { id: 'note', header: TARGETS.details.entryNote, cell: (row) => row.note },
    // who entered it has a column of its own: a manager's entry for someone is told from their own at a glance
    { id: 'by', header: TARGETS.details.entryBy, width: '26%', cell: (row) => row.enteredBy.displayName },
    { id: 'value', header: TARGETS.details.entryValue, width: '20%', align: 'end', cell: (row) => (target ? formatValue(target.unit, row.value) : row.value) },
  ];
  return (
    <Block title={TARGETS.details.entries}>
      <DataTable
        caption={TARGETS.details.entriesCaption}
        columns={columns}
        rows={entries}
        rowKey={(row) => row.id}
        loading={target === null}
        empty={{ message: target !== null && target.periodTo < istToday() ? TARGETS.details.entriesEmptyEnded : TARGETS.details.entriesEmpty }}
      />
    </Block>
  );
}
