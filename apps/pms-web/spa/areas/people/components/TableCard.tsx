// The card every people table sits in, in the dashboard's chart row: the card is as tall as the row whether the table is loading,
// empty, failed or full, and what does not fit scrolls inside it under a header row that stays. Its heading carries an info tooltip
// with the table's definition, and its foot holds the pager. With nothing to show it is the kit's EmptyCard: the same header and
// height, one muted line and at most one quiet button. The route's skeleton draws it too, so it is in the eager bundle: keep it small.
import { Card, DataTable, type DataTableColumn, EmptyCard, type MenuAction } from '@pms/ui';
import type { ReactNode } from 'react';
import { DashRow } from '../../_kit/dash.tsx';

export interface TableCardProps<T> {
  heading: string;
  /** The table's definition, in the info tooltip after the heading. */
  info: string;
  /** Names the table for assistive technology. */
  caption: string;
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  rowHref?: ((row: T) => string) | undefined;
  /** The rows are on their way: the table's own skeleton, in the same boxes. */
  loading?: boolean;
  /** With nothing to show: one muted line and at most one quiet button, in the card's own header and height. */
  empty?: { message: string; action?: { label: string; onPress: () => void } | undefined } | undefined;
  /** Instead of the table: a read that failed, in the card's own height. */
  failed?: ReactNode;
  /** The card's overflow menu: real actions only. */
  more?: { label: string; items: readonly MenuAction[] };
  /** The card's foot: the pager. */
  footer?: ReactNode;
  /** compact (32) by default; the admin roster, whose rows hold a menu, is regular (44). */
  density?: 'regular' | 'compact';
}

export function TableCard<T>({ heading, info, caption, columns, rows, rowKey, rowHref, loading = false, empty, failed, more, footer, density = 'compact' }: TableCardProps<T>): ReactNode {
  return (
    <DashRow height="chart" columns="1" tour="people.list">
      {empty !== undefined && failed === undefined && !loading ? (
        <EmptyCard heading={heading} info={info} icon="users" message={empty.message} {...(empty.action === undefined ? {} : { action: empty.action })} />
      ) : (
        <Card as="section" fixed padding="sm" className="motion-rise" icon="users" heading={heading} info={info} {...(more === undefined ? {} : { more })} {...(footer === undefined ? {} : { footer })}>
          {failed ?? <DataTable flush truncate density={density} caption={caption} columns={columns} rows={rows} rowKey={rowKey} loading={loading} {...(rowHref === undefined ? {} : { rowHref })} />}
        </Card>
      )}
    </DashRow>
  );
}
