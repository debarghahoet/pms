// The cycle's reviews as a table in the kit's one table structure: a line to a cell at 44 high, fixed column widths (the person widest,
// then department and manager, then the grades), a sticky header with sortable person, department and grade, and a
// click anywhere on a row to calibrate it. The admin's own review is held back. Paging and sorting are the tab's; this draws one page.
import type { WsGrade, WsReviewCalibrationRow } from '@pms/contracts/api';
import { Avatar, DataTable, type DataTableColumn, type DataTableEmpty } from '@pms/ui';
import type { ReactNode } from 'react';
import { GradeTag } from '../components/chips.tsx';
import { Muted } from '../components/layout.tsx';
import { REVIEWS } from '../copy.ts';
import { tierOf, labelOf } from '../model.ts';
import styles from './calibration.module.css';

const T = REVIEWS.calibration.table;

export type CalibrationSort = { id: 'person' | 'department' | 'grade'; direction: 'ascending' | 'descending' };

export interface CalibrationTableProps {
  rows: readonly WsReviewCalibrationRow[];
  scale: readonly WsGrade[];
  hrefOf: (reviewId: string) => string;
  sort: CalibrationSort;
  onSort: (id: string) => void;
  /** What shows when no row matches the filter. */
  empty: DataTableEmpty;
}

export function CalibrationTable({ rows, scale, hrefOf, sort, onSort, empty }: CalibrationTableProps): ReactNode {
  const columns: DataTableColumn<WsReviewCalibrationRow>[] = [
    {
      id: 'person',
      header: T.columns.person,
      width: '30%',
      sortable: true,
      title: (row) => row.subject.displayName,
      cell: (row) => (
        <span className={styles.person}>
          <Avatar name={row.subject.displayName} size="sm" />
          {row.subject.displayName}
        </span>
      ),
    },
    { id: 'department', header: T.columns.department, width: '22%', sortable: true, cell: (row) => row.subject.department?.name ?? REVIEWS.none },
    { id: 'manager', header: T.columns.manager, width: '20%', cell: (row) => row.manager?.displayName ?? REVIEWS.none },
    {
      id: 'grade',
      header: T.columns.proposed,
      width: '14%',
      sortable: true,
      title: (row) => (row.own ? T.held : (labelOf(scale, row.proposedGrade) ?? REVIEWS.noGrade)),
      cell: (row) => (row.own ? <Muted>{T.held}</Muted> : <GradeTag label={labelOf(scale, row.proposedGrade)} tier={tierOf(scale, row.proposedGrade)} />),
    },
    {
      id: 'final',
      header: T.columns.final,
      width: '14%',
      title: (row) => (row.own ? '' : (labelOf(scale, row.finalGrade) ?? T.noGradeYet)),
      cell: (row) => (row.own ? null : row.finalGrade === null ? <Muted>{T.noGradeYet}</Muted> : <GradeTag label={labelOf(scale, row.finalGrade)} tier={tierOf(scale, row.finalGrade)} />),
    },
  ];
  return <DataTable flush truncate caption={REVIEWS.calibration.caption} columns={columns} rows={rows} rowKey={(row) => row.id} rowHref={(row) => hrefOf(row.id)} sort={sort} onSort={onSort} empty={empty} />;
}
