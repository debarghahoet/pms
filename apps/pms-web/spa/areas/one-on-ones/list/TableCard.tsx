// The card every one-on-ones table sits in, in the dashboard's chart row: it is as tall as the row whether the table is loading,
// empty, failed or full, and what does not fit scrolls inside it under a header row that stays. Its foot pages the rows 25 at a
// time. The route's skeleton draws it too, so it is in the eager bundle: keep it small.
import { Card, DataTable, type DataTableColumn, EmptyCard, type IconName, Pager } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { DashRow } from '../../_kit/dash.tsx';
import { ONE_ON_ONES } from '../copy.ts';

export const PAGE_SIZE = 25;

export interface TableCardProps<T> {
  heading: string;
  /** The definition, in the info icon after the title. */
  info?: string | undefined;
  caption: string;
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  rowHref?: ((row: T) => string) | undefined;
  loading?: boolean;
  /** What the card says with no rows: one muted line, and the one thing to do when the person can do it. */
  empty?: { message: string; action?: { label: string; onPress: () => void } | undefined };
  density?: 'compact' | 'regular' | 'control';
  /** More than the page reads: said in the foot, beside the pager. */
  truncated?: boolean;
  tour?: string;
  icon?: IconName;
}

/** An empty range says nothing: while the rows load there is no "0–0 of 0" to read. */
const LABELS = { ...ONE_ON_ONES.list.foot, range: (from: number, to: number, total: number): string => (total === 0 ? '' : ONE_ON_ONES.list.foot.range(from, to, total)) };

export function TableCard<T>({ heading, info, caption, columns, rows, rowKey, rowHref, loading = false, empty, density = 'regular', truncated = false, tour, icon = 'calendar' }: TableCardProps<T>): ReactNode {
  const [start, setStart] = useState(0);
  if (!loading && rows.length === 0 && empty !== undefined) {
    return (
      <DashRow height="chart" columns="1" {...(tour === undefined ? {} : { tour })}>
        <EmptyCard heading={heading} {...(info === undefined ? {} : { info })} icon={icon} message={empty.message} {...(empty.action === undefined ? {} : { action: empty.action })} />
      </DashRow>
    );
  }
  const from = Math.min(start, Math.max(0, Math.floor((rows.length - 1) / PAGE_SIZE) * PAGE_SIZE));
  return (
    <DashRow height="chart" columns="1" {...(tour === undefined ? {} : { tour })}>
      <Card
        as="section"
        fixed
        padding="sm"
        className="motion-rise"
        icon={icon}
        heading={heading}
        {...(info === undefined ? {} : { info })}
        footer={
          <>
            <span>{truncated ? LABELS.more : ''}</span>
            <Pager start={from} pageSize={PAGE_SIZE} total={loading ? 0 : rows.length} labels={LABELS} onChange={setStart} />
          </>
        }
      >
        <DataTable
          flush
          truncate
          caption={caption}
          columns={columns}
          rows={rows.slice(from, from + PAGE_SIZE)}
          rowKey={rowKey}
          density={density}
          loading={loading}
          {...(rowHref === undefined ? {} : { rowHref })}
        />
      </Card>
    </DashRow>
  );
}
