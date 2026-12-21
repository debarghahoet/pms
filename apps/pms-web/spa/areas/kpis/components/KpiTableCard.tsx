// The card a list of KPIs sits in: a table of KPIs, each row a link that opens the KPI's drawer (`?kpi=`). The card is as tall as its row
// whether loading, empty or full, and what does not fit scrolls inside it. The page's skeleton draws it too, so it is in the eager bundle.
import type { PilotKpi, PilotKpiView } from '@pms/contracts/api';
import { Card, DataTable, type DataTableColumn, EmptyCard } from '@pms/ui';
import type { ReactNode } from 'react';
import { RatingChip } from '../../../shared/status/RatingChip.tsx';
import { DashRow } from '../../_kit/dash.tsx';
import { KPIS, periodShort, periodWord } from '../copy.ts';
import { latestRating, noteOf } from '../model.ts';
import styles from './kpis.module.css';

/** Who the table is for: the person reading their own, or someone reading a report's. */
export type TableFor = 'mine' | 'report';

const cell = (text: string): ReactNode => <span className={styles.cell}>{text}</span>;

/** The KPIs table's columns. The skeleton takes the headers and leaves the cells empty. */
export function kpiColumns(view: Pick<PilotKpiView, 'window'> | null, who: TableFor): DataTableColumn<PilotKpi>[] {
  const note = (kpi: PilotKpi): string => {
    if (kpi.state === 'closed') return KPIS.table.note.closed;
    const entry = view === null ? undefined : noteOf(kpi, view.window.current);
    if (who === 'mine') return entry === undefined ? KPIS.table.note.toWrite : KPIS.table.note.written;
    return entry === undefined ? KPIS.table.note.notWritten : KPIS.table.note.written;
  };
  const rating = (kpi: PilotKpi): ReactNode => {
    const { rating: latest, dueFor } = latestRating(kpi);
    const given =
      latest === undefined ? null : (
        <span className={styles.rating}>
          <RatingChip level={latest.level} />
          <span className={styles.ratingPeriod}>{KPIS.table.rating.periodAfter(periodShort(latest.periodId))}</span>
        </span>
      );
    // the person sees the latest rating with its period, or that there is none; the manager sees what is to rate now, with its period
    if (who === 'mine') return given ?? cell(KPIS.table.rating.none);
    if (dueFor !== undefined) return cell(KPIS.table.rating.toRate(periodShort(dueFor)));
    return given ?? cell(KPIS.table.rating.notYet);
  };
  return [
    { id: 'kpi', header: KPIS.columns.kpi, width: '40%', cell: (kpi) => cell(kpi.title), title: (kpi) => kpi.title },
    { id: 'period', header: KPIS.columns.period, width: '14%', cell: (kpi) => cell(periodWord(kpi.period)) },
    { id: 'note', header: who === 'mine' ? KPIS.columns.note : KPIS.columns.thisMonth, width: '22%', cell: (kpi) => cell(note(kpi)) },
    { id: 'rating', header: who === 'mine' ? KPIS.columns.rating : KPIS.columns.reportRating, width: '24%', cell: (kpi) => rating(kpi) },
  ];
}

export interface KpiTableCardProps {
  heading: string;
  /** The definition, in the info tooltip after the heading. */
  info?: string | undefined;
  /** One muted line under the heading: a fact about these KPIs. */
  description?: string | undefined;
  caption: string;
  who: TableFor;
  view: Pick<PilotKpiView, 'window'> | null;
  rows: readonly PilotKpi[];
  /** The address of a KPI's drawer. */
  hrefOf: (kpi: PilotKpi) => string;
  loading?: boolean;
  /** With no rows: the one muted line. */
  empty: string;
}

export function KpiTableCard({ heading, info, description, caption, who, view, rows, hrefOf, loading = false, empty }: KpiTableCardProps): ReactNode {
  const columns = kpiColumns(view, who);
  return (
    <DashRow height="panel" columns="1">
      {rows.length === 0 && !loading ? (
        <EmptyCard kind="table" columns={columns} heading={heading} {...(info === undefined ? {} : { info })} message={empty} />
      ) : (
        <Card as="section" fixed padding="sm" heading={heading} {...(info === undefined ? {} : { info })} {...(description === undefined ? {} : { description })}>
          <DataTable flush truncate caption={caption} columns={columns} rows={rows} rowKey={(kpi) => kpi.id} rowHref={hrefOf} loading={loading} />
        </Card>
      )}
    </DashRow>
  );
}
