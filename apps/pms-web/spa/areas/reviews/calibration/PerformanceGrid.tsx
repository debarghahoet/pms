// Performance against potential, as a table of three bands by three potentials: each band a row, each potential a column, and
// each cell naming the people in it as links to their calibration. The kit's table gives the row and column headers, and
// below 600 px stacks each band into a card whose cells carry their column's name, so no cell relies on position or colour.
import type { WsReviewBand, WsReviewCalibration, WsReviewPotential } from '@pms/contracts/api';
import { DataTable, type DataTableColumn, Link } from '@pms/ui';
import type { ReactNode } from 'react';
import { Section } from '../../../shared/layout.tsx';
import { Muted, Note, Stack } from '../components/layout.tsx';
import { REVIEWS } from '../copy.ts';
import styles from './calibration.module.css';

const G = REVIEWS.calibration.grid;
const BANDS: readonly WsReviewBand[] = ['high', 'medium', 'low'];
const POTENTIALS: readonly WsReviewPotential[] = ['low', 'medium', 'high'];

export interface PerformanceGridProps {
  calibration: WsReviewCalibration;
  /** The address of a person's calibration drawer. */
  hrefOf: (personId: string) => string;
}

export function PerformanceGrid({ calibration, hrefOf }: PerformanceGridProps): ReactNode {
  const peopleIn = (band: WsReviewBand, potential: WsReviewPotential) => calibration.grid.find((cell) => cell.band === band && cell.potential === potential)?.people ?? [];
  const columns: DataTableColumn<WsReviewBand>[] = [
    { id: 'band', header: G.performance, width: '19%', cell: (band) => REVIEWS.band[band] },
    ...POTENTIALS.map(
      (potential): DataTableColumn<WsReviewBand> => ({
        id: potential,
        header: REVIEWS.potential[potential],
        width: '27%',
        cell: (band) => {
          const people = peopleIn(band, potential);
          return people.length === 0 ? (
            <Muted>{G.emptyCell}</Muted>
          ) : (
            <Stack gap="tight">
              <span className={styles.count}>{G.people(people.length)}</span>
              <ul className={styles.names} role="list">
                {people.map((person) => (
                  <li key={person.id}>
                    <Link variant="standalone" href={hrefOf(person.id)}>
                      {person.displayName}
                    </Link>
                  </li>
                ))}
              </ul>
            </Stack>
          );
        },
      }),
    ),
  ];
  return (
    <Section title={G.heading} note={G.note}>
      <Stack>
        <DataTable caption={G.caption} columns={columns} rows={BANDS} rowKey={(band) => band} />
        {calibration.unplaced > 0 ? <Note>{G.unplaced(calibration.unplaced)}</Note> : null}
      </Stack>
    </Section>
  );
}
