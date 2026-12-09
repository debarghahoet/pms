// Every review of the cycle as a table: the person, their manager, the grade and potential proposed and the final ones, and
// whether promotion is recommended. A row opens the person's calibration. The admin's own review is held back.
import type { WsGrade, WsReviewCalibrationRow } from '@pms/contracts/api';
import { DataTable, type DataTableColumn, StatusChip } from '@pms/ui';
import type { ReactNode } from 'react';
import { GradeChip } from '../components/chips.tsx';
import { Muted, Stack } from '../components/layout.tsx';
import { PersonCell } from '../components/PersonCell.tsx';
import { REVIEWS } from '../copy.ts';
import { bandOf, labelOf } from '../model.ts';

const T = REVIEWS.calibration.table;

/** A grade chip for a grade key of the cycle's scale, and the potential in words beside it. */
function GradeAndPotential({ scale, grade, potential, none }: { scale: readonly WsGrade[]; grade: string | null; potential: WsReviewCalibrationRow['proposedPotential']; none?: string }): ReactNode {
  return (
    <Stack gap="tight">
      {grade === null && none !== undefined ? <Muted>{none}</Muted> : <GradeChip label={labelOf(scale, grade)} band={bandOf(scale, grade)} />}
      {potential ? <Muted>{REVIEWS.potential[potential]}</Muted> : null}
    </Stack>
  );
}

export interface CalibrationTableProps {
  rows: readonly WsReviewCalibrationRow[];
  scale: readonly WsGrade[];
  hrefOf: (reviewId: string) => string;
  /** What shows when no row matches the filter. */
  empty: ReactNode;
}

export function CalibrationTable({ rows, scale, hrefOf, empty }: CalibrationTableProps): ReactNode {
  const columns: DataTableColumn<WsReviewCalibrationRow>[] = [
    { id: 'person', header: T.columns.person, width: '26%', cell: (row) => <PersonCell name={row.subject.displayName} line={row.subject.designation} /> },
    { id: 'manager', header: T.columns.manager, width: '18%', cell: (row) => row.manager?.displayName ?? <Muted>{T.noManager}</Muted> },
    {
      id: 'proposed',
      header: T.columns.proposed,
      width: '20%',
      cell: (row) => (row.own ? <Muted>{T.held}</Muted> : <GradeAndPotential scale={scale} grade={row.proposedGrade} potential={row.proposedPotential} />),
    },
    {
      id: 'final',
      header: T.columns.final,
      width: '20%',
      cell: (row) => (row.own ? null : <GradeAndPotential scale={scale} grade={row.finalGrade} potential={row.finalPotential} none={T.noGradeYet} />),
    },
    { id: 'promotion', header: T.columns.promotion, width: '16%', cell: (row) => (row.promotionRecommended ? <StatusChip tone="info">{T.recommended}</StatusChip> : <Muted>{REVIEWS.none}</Muted>) },
  ];
  return <DataTable caption={REVIEWS.calibration.caption} columns={columns} rows={rows} rowKey={(row) => row.id} rowHref={(row) => hrefOf(row.id)} empty={empty} />;
}
