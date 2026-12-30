// The check's figures (one row for each pilot department) and the people behind them, and the result of an import.
import type { PilotKekaImportResult, PilotKekaScopeReport, PilotKekaSyncReport } from '@pms/contracts/api';
import { DataTable, type DataTableColumn, InlineMessage } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatCount } from '../../../format.ts';
import { PEOPLE } from '../copy.ts';
import { KekaEmpty } from './KekaEmpty.tsx';
import { type KekaRow, kekaRows, resultLine } from './kekaImportModel.ts';
import { matchingLines } from './kekaWords.ts';
import styles from './orgTree.module.css';

const W = PEOPLE.tree.kekaImport;

const figure = (id: string, header: string, value: (row: PilotKekaScopeReport) => number): DataTableColumn<PilotKekaScopeReport> => ({
  id,
  header,
  align: 'end',
  cell: (row) => formatCount(value(row)),
});

const DEPARTMENTS: readonly DataTableColumn<PilotKekaScopeReport>[] = [
  { id: 'department', header: W.columns.department, width: '28%', cell: (row) => row.name, title: (row) => row.name },
  figure('working', W.columns.working, (row) => row.working),
  figure('members', W.columns.members, (row) => row.members),
  figure('intern', W.columns.intern, (row) => row.excluded.intern),
  figure('partTime', W.columns.partTime, (row) => row.excluded.partTime),
  figure('under3Months', W.columns.under3Months, (row) => row.excluded.under3Months),
];

export const PEOPLE_COLUMNS: readonly DataTableColumn<KekaRow>[] = [
  { id: 'name', header: W.peopleColumns.name, width: '28%', cell: (row) => row.name, title: (row) => row.name },
  { id: 'change', header: W.peopleColumns.change, width: '28%', cell: (row) => row.change, title: (row) => row.change },
  { id: 'note', header: W.peopleColumns.note, cell: (row) => row.note, title: (row) => row.note },
];

function PeopleRows({ caption, rows }: { caption: string; rows: readonly KekaRow[] }): ReactNode {
  return <DataTable flush truncate density="compact" caption={caption} columns={PEOPLE_COLUMNS} rows={rows} rowKey={(row) => row.key} />;
}

/** `showPeople` is off once an import has run over this check: its own list is the one that still holds. */
export function KekaReport({ report, showPeople }: { report: PilotKekaSyncReport; showPeople: boolean }): ReactNode {
  const rows = kekaRows(report.items);
  const disagrees = report.scope.reduce((sum, department) => sum + department.probationFlagDisagrees, 0);
  return (
    <>
      {report.truncated ? <InlineMessage variant="info">{W.partial}</InlineMessage> : null}
      <DataTable flush truncate density="compact" caption={W.caption} columns={DEPARTMENTS} rows={report.scope} rowKey={(row) => row.kekaId} />
      <p className={styles.kekaLine}>{W.outside(report.managersFromOutside)}</p>
      {matchingLines(report).map((line) => (
        <p key={line} className={styles.kekaLine}>
          {line}
        </p>
      ))}
      {disagrees === 0 ? null : <p className={styles.kekaQuiet}>{W.probation(disagrees)}</p>}
      {!showPeople ? null : rows.length === 0 ? <KekaEmpty kind="table" columns={PEOPLE_COLUMNS} message={W.noChanges} /> : <PeopleRows caption={W.peopleCaption} rows={rows} />}
    </>
  );
}

export function KekaResult({ result }: { result: PilotKekaImportResult }): ReactNode {
  const rows = kekaRows(result.items, W.notFinished);
  return (
    <>
      <InlineMessage variant={result.failed > 0 ? 'error' : 'info'} live>
        {resultLine(result)}
      </InlineMessage>
      {result.truncated ? <p className={styles.kekaQuiet}>{W.result.more}</p> : null}
      {rows.length === 0 ? null : <PeopleRows caption={W.lookCaption} rows={rows} />}
    </>
  );
}
