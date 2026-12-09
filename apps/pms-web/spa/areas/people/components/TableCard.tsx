// The card every people table sits in, in the dashboard's chart row: the card is as tall as the row whether the table is loading,
// empty, failed or full, and what does not fit scrolls inside it under a header row that stays. Its foot holds the pager. The
// route's skeleton draws it too, so it is in the eager bundle: keep it small.
import { Card, DataTable, type DataTableColumn, type MenuAction } from '@pms/ui';
import type { ReactNode } from 'react';
import { DashRow } from '../../_kit/dash.tsx';

export interface TableCardProps<T> {
  heading: string;
  /** Names the table for assistive technology. */
  caption: string;
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  rowHref?: ((row: T) => string) | undefined;
  /** The rows are on their way: the table's own skeleton, in the same boxes. */
  loading?: boolean;
  /** What the table says with no rows. */
  empty?: ReactNode;
  /** Instead of the table: a read that failed, in the card's own height. */
  failed?: ReactNode;
  /** The table card's compact rows (32 high); `regular` (40) or `control` (48) where a row holds a control or two lines. */
  density?: 'compact' | 'regular' | 'control';
  /** The card's overflow menu: real actions only. */
  more?: { label: string; items: readonly MenuAction[] };
  /** The card's foot: the pager. */
  footer?: ReactNode;
}

export function TableCard<T>({ heading, caption, columns, rows, rowKey, rowHref, loading = false, empty, failed, density = 'compact', more, footer }: TableCardProps<T>): ReactNode {
  return (
    <DashRow height="chart" columns="1" tour="people.list">
      <Card as="section" fixed padding="sm" className="motion-rise" icon="users" heading={heading} {...(more === undefined ? {} : { more })} {...(footer === undefined ? {} : { footer })}>
        {/* ADOPT: Card info tooltip for the table's definition */}
        {failed ?? (
          <DataTable
            flush
            truncate
            caption={caption}
            columns={columns}
            rows={rows}
            rowKey={rowKey}
            density={density}
            loading={loading}
            {...(rowHref === undefined ? {} : { rowHref })}
            {...(empty === undefined ? {} : { empty })}
          />
        )}
      </Card>
    </DashRow>
  );
}
