// The card every feedback table sits in, in the dashboard's chart row: it is as tall as the row whether the table is loading,
// empty or full, and what does not fit scrolls inside it under a header row that stays. Its foot pages the rows 25 at a time. The
// route's skeleton draws it too, so it is in the eager bundle: keep it small.
import { Card, DataTable, type DataTableColumn, EmptyCard, Pager } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { DashRow } from '../../_kit/dash.tsx';
import { FEEDBACK } from '../copy.ts';

export const PAGE_SIZE = 25;

export interface TableCardProps<T> {
  heading: string;
  /** The definition, in the info icon after the title. */
  info: string;
  caption: string;
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  rowHref?: ((row: T) => string) | undefined;
  loading?: boolean;
  /** The rows shown are stand-ins while the real ones load: the pager counts none of them. */
  placeholder?: boolean;
  /** What the card says with no rows: one muted line, and the one thing to do when the person can do it. */
  empty?: { message: string; action?: { label: string; onPress: () => void } | undefined };
}

const LABELS = { range: (from: number, to: number, total: number): string => (total === 0 ? '' : FEEDBACK.card.range(from, to, total)), previous: FEEDBACK.card.previous, next: FEEDBACK.card.next, first: FEEDBACK.card.first, last: FEEDBACK.card.last };

export function TableCard<T>({ heading, info, caption, columns, rows, rowKey, rowHref, loading = false, placeholder = false, empty }: TableCardProps<T>): ReactNode {
  const [start, setStart] = useState(0);
  if (!loading && rows.length === 0 && empty !== undefined) {
    return (
      <DashRow height="chart" columns="1" tour="feedback.list">
        <EmptyCard kind="table" columns={columns} heading={heading} info={info} icon="message" message={empty.message} {...(empty.action === undefined ? {} : { action: empty.action })} />
      </DashRow>
    );
  }
  const from = Math.min(start, Math.max(0, Math.floor((rows.length - 1) / PAGE_SIZE) * PAGE_SIZE));
  return (
    <DashRow height="chart" columns="1" tour="feedback.list">
      <Card as="section" fixed padding="sm" icon="message" heading={heading} info={info} footer={<Pager start={from} pageSize={PAGE_SIZE} total={loading || placeholder ? 0 : rows.length} labels={LABELS} onChange={setStart} />}>
        <DataTable
          flush
          truncate
          caption={caption}
          columns={columns}
          rows={rows.slice(from, from + PAGE_SIZE)}
          rowKey={rowKey}
          density="regular"
          loading={loading}
          {...(rowHref === undefined ? {} : { rowHref })}
        />
      </Card>
    </DashRow>
  );
}
