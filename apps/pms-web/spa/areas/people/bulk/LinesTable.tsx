// The file's lines as a table: one row a line, with the line's number, the person, and a result column that is the
// check's findings before the run and the run's results after it. A real table, so a screen reader reads each cell
// with its column; below 600 px the rows stack as cards.
import { DataTable, type DataTableColumn, ScrollArea } from '@pms/ui';
import type { ReactNode } from 'react';
import { Muted, Name, Words } from '../components/text.tsx';
import { PEOPLE } from '../copy.ts';
import styles from './bulk.module.css';
import type { CsvPerson } from './csv.ts';

interface Entry {
  line: CsvPerson;
  /** The line's place in the file's lines, which is where its result is in the run's. */
  index: number;
}

export interface LinesTableProps {
  lines: readonly CsvPerson[];
  /** The second line under a person: the check shows where they sit, the run only their address. */
  detail: (line: CsvPerson) => string;
  /** The line's last cell: its findings or its result. */
  result: (line: CsvPerson, index: number) => ReactNode;
  resultHeader: string;
}

/** The lines, in a box that scrolls on its own, so a long file never makes the drawer taller than the screen. */
export function LinesTable({ lines, detail, result, resultHeader }: LinesTableProps): ReactNode {
  const words = PEOPLE.bulk.table;
  const entries: Entry[] = lines.map((line, index) => ({ line, index }));
  const columns: DataTableColumn<Entry>[] = [
    { id: 'line', header: words.line, cell: ({ line }) => <Muted>{PEOPLE.bulk.preview.line(line.line)}</Muted>, width: '18%' },
    {
      id: 'person',
      header: words.person,
      cell: ({ line }) => (
        <Words>
          <Name>{line.displayName === '' ? line.workEmail : line.displayName}</Name>
          <Muted>{detail(line)}</Muted>
        </Words>
      ),
      width: '40%',
    },
    { id: 'result', header: resultHeader, cell: ({ line, index }) => result(line, index) },
  ];
  return (
    <div className={styles.scroll}>
      <ScrollArea aria-label={PEOPLE.bulk.preview.caption}>
        <DataTable caption={PEOPLE.bulk.preview.caption} columns={columns} rows={entries} rowKey={({ line }) => String(line.line)} />
      </ScrollArea>
    </div>
  );
}
