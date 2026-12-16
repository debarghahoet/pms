// The people in one cell of the performance and potential grid, in a side panel opened by `?cell=`: a compact table of name,
// department, manager and proposed grade, each with a link that opens that person's calibration (which replaces this panel: never two
// overlays deep). The panel's address can be shared; Back closes it.
import type { WsReviewCalibration } from '@pms/contracts/api';
import { Button, DataTable, Drawer, Link } from '@pms/ui';
import type { ReactNode } from 'react';
import { useLastShown } from '../components/useLastShown.ts';
import { GradeTag } from '../components/chips.tsx';
import { Muted } from '../components/layout.tsx';
import { REVIEWS } from '../copy.ts';
import { tierOf, labelOf, reviewsHref, type ReviewsSearch } from '../model.ts';
import { BANDS, POTENTIALS } from './PotentialGrid.tsx';

const G = REVIEWS.calibration.grid;

export interface CellDrawerProps {
  /** The cell from the address (`high-medium`), or undefined while closed. */
  cell: string | undefined;
  calibration: WsReviewCalibration;
  search: ReviewsSearch;
  onOpenChange: (isOpen: boolean) => void;
}

export function CellDrawer({ cell, calibration, search, onOpenChange }: CellDrawerProps): ReactNode {
  const shown = useLastShown(cell);
  const [bandKey, potentialKey] = (shown ?? '').split('-');
  const band = BANDS.find((b) => b === bandKey);
  const potential = POTENTIALS.find((p) => p === potentialKey);
  const people = band === undefined || potential === undefined ? [] : (calibration.grid.find((c) => c.band === band && c.potential === potential)?.people ?? []);
  const rows = people.flatMap((person) => calibration.rows.filter((row) => row.id === person.id));
  const scale = calibration.cycle.gradeScale;
  const name = band === undefined || potential === undefined ? '' : G.names[band][potential];
  return (
    <Drawer
      size="lg"
      title={band === undefined || potential === undefined ? G.heading : G.panelTitle(name, people.length)}
      {...(band === undefined || potential === undefined ? {} : { description: G.panelNote(REVIEWS.band[band], REVIEWS.potentialShort[potential]) })}
      isOpen={cell !== undefined}
      onOpenChange={onOpenChange}
      footer={<Button slot="close" data-footer-lead>{G.close}</Button>}
    >
      {rows.length === 0 ? (
        <Muted>{G.panelEmpty}</Muted>
      ) : (
        <DataTable
          flush
          truncate
          caption={G.panelTitle(name, people.length)}
          rows={rows}
          rowKey={(row) => row.id}
          columns={[
            { id: 'person', header: G.columns.person, width: '24%', cell: (row) => row.subject.displayName },
            { id: 'department', header: G.columns.department, width: '20%', cell: (row) => row.subject.department?.name ?? REVIEWS.none },
            { id: 'manager', header: G.columns.manager, width: '22%', cell: (row) => row.manager?.displayName ?? REVIEWS.none },
            { id: 'grade', header: G.columns.proposed, width: '18%', cell: (row) => <GradeTag label={labelOf(scale, row.proposedGrade)} tier={tierOf(scale, row.proposedGrade)} /> },
            {
              id: 'calibrate',
              header: G.columns.calibrate,
              width: '16%',
              hideHeader: true,
              align: 'end',
              cell: (row) => (
                <Link variant="standalone" href={reviewsHref(search, { tab: 'calibration', cell: undefined, person: row.id })} aria-label={G.calibrate(row.subject.displayName)}>
                  {G.calibrateAction}
                </Link>
              ),
            },
          ]}
        />
      )}
    </Drawer>
  );
}
