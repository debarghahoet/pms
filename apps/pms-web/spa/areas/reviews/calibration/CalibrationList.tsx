// The cycle's reviews in a card of the chart row's height: a filter between everyone and those who still need a final grade, the table
// in the kit's one structure (ten rows to a page, a sortable header), and the pager in the card's foot. The card's menu downloads the
// rows as CSV. Sorting and paging are local; "everyone or needs a grade" is in the address.
import type { WsGrade, WsReviewCalibrationRow } from '@pms/contracts/api';
import { Button, Card, FilterSelect, Pager } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { downloadCsv } from '../../_kit/csv.ts';
import { PageEmpty } from '../../../shared/layout.tsx';
import { REVIEWS } from '../copy.ts';
import { CalibrationTable, type CalibrationSort } from './CalibrationTable.tsx';

const C = REVIEWS.calibration;

/** Rows to a page: ten, the standard's page of a table (ui-standards 4, "Table"). The card keeps its row's height, so rows past the fifth scroll under the sticky header. */
export const PAGE_SIZE = 10;

export interface CalibrationListProps {
  rows: readonly WsReviewCalibrationRow[];
  scale: readonly WsGrade[];
  hrefOf: (reviewId: string) => string;
  /** Only the people who still need a final grade. */
  todo: boolean;
  onShow: (show: 'all' | 'todo') => void;
  /** Back to everyone, from the empty state. */
  onShowAll: () => void;
}

export function CalibrationList({ rows, scale, hrefOf, todo, onShow, onShowAll }: CalibrationListProps): ReactNode {
  const [sort, setSort] = useState<CalibrationSort>({ id: 'person', direction: 'ascending' });
  const [start, setStart] = useState(0);
  const gradeIndex = (key: string | null): number => (key === null ? 99 : scale.findIndex((g) => g.key === key));
  const sorted = [...rows].sort((a, b) => {
    const order =
      sort.id === 'person'
        ? a.subject.displayName.localeCompare(b.subject.displayName)
        : sort.id === 'department'
          ? (a.subject.department?.name ?? '').localeCompare(b.subject.department?.name ?? '')
          : gradeIndex(a.proposedGrade) - gradeIndex(b.proposedGrade);
    return sort.direction === 'ascending' ? order : -order;
  });
  const sortBy = (id: string): void => {
    setStart(0);
    setSort((was) => ({ id: id as CalibrationSort['id'], direction: was.id === id && was.direction === 'ascending' ? 'descending' : 'ascending' }));
  };
  return (
    <Card
      as="section"
      fixed
      icon="users"
      heading={todo ? C.table.todoHeading : C.table.heading}
      footer={<Pager start={start} pageSize={PAGE_SIZE} total={sorted.length} onChange={setStart} labels={C.table.page} />}
      filter={
        // a filter of the list, so a FilterSelect as on Team reviews: segments only switch how the same data is shown (ui-standards, a separate variant for each use)
        <FilterSelect
          label={REVIEWS.team.show}
          allLabel={C.table.filter.all}
          options={[{ id: 'todo', name: C.table.filter.todo }]}
          value={todo ? 'todo' : undefined}
          onChange={(id) => {
            setStart(0);
            onShow(id === 'todo' ? 'todo' : 'all');
          }}
        />
      }
      more={{
        label: C.table.more,
        items: [
          {
            id: 'csv',
            label: C.table.download,
            onAction: () =>
              downloadCsv('calibration.csv', [
                [C.table.columns.person, C.table.columns.manager, C.table.columns.proposed, C.table.columns.final],
                ...sorted.filter((row) => !row.own).map((row) => [row.subject.displayName, row.manager?.displayName ?? '', row.proposedGrade ?? '', row.finalGrade ?? '']),
              ]),
          },
        ],
      }}
    >
      <CalibrationTable
        rows={sorted.slice(start, start + PAGE_SIZE)}
        sort={sort}
        onSort={sortBy}
        scale={scale}
        hrefOf={hrefOf}
        empty={
          todo ? (
            <PageEmpty title={C.tiles.allSet} level={3} placeholder={false} action={<Button variant="quiet" onPress={onShowAll}>{REVIEWS.team.noMatch.action}</Button>} />
          ) : (
            <PageEmpty title={C.tiles.nobody} level={3} placeholder={false} />
          )
        }
      />
    </Card>
  );
}
