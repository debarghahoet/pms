import type { WsTarget, WsTargetEntry } from '@pms/contracts/api';
import { DataTable, type DataTableColumn, EmptyState } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate } from '../../../format.ts';
import { Muted, Words } from '../components/text.tsx';
import { TARGETS } from '../copy.ts';
import { formatValue } from '../model.ts';
import { Block } from './Block.tsx';

/** The target's entries, newest first, as a table. `target` is null while the drawer's own read is on its way: the table shows its skeleton rows. */
export function EntriesSection({ target, entries }: { target: WsTarget | null; entries: readonly WsTargetEntry[] }): ReactNode {
  const columns: DataTableColumn<WsTargetEntry>[] = [
    { id: 'date', header: TARGETS.details.entryDate, width: '30%', cell: (row) => formatDate(row.entryOn, { dense: true }) },
    { id: 'value', header: TARGETS.details.entryValue, width: '30%', align: 'end', cell: (row) => (target ? formatValue(target.unit, row.value) : row.value) },
    {
      id: 'note',
      header: TARGETS.details.entryNote,
      cell: (row) => (
        <Words>
          {row.note === '' ? null : <span>{row.note}</span>}
          {target && row.enteredBy.id !== target.subject.id ? <Muted>{TARGETS.details.entryBy(row.enteredBy.displayName)}</Muted> : null}
        </Words>
      ),
    },
  ];
  return (
    <Block title={TARGETS.details.entries}>
      <DataTable
        caption={TARGETS.details.entriesCaption}
        columns={columns}
        rows={entries}
        rowKey={(row) => row.id}
        loading={target === null}
        empty={<EmptyState title={TARGETS.details.entriesEmpty.title} headingLevel={4}>{TARGETS.details.entriesEmpty.body}</EmptyState>}
      />
    </Block>
  );
}
