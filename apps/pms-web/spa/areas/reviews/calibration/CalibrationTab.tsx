// Calibration (admins): every review of a cycle with its proposed and final grade, the distribution of grades against what
// the scale expects, the grid of performance against potential, and the drawer (`?person=`) where a final grade and
// potential are set with a note. The header's one primary action publishes the grades.
import { Button, Icon } from '@pms/ui';
import { type ReactNode, useId, useState } from 'react';
import { Dash, DashRow } from '../../_kit/dash.tsx';
import { PageEmpty, PageError } from '../../../shared/layout.tsx';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { AdvanceDialog } from '../components/AdvanceDialog.tsx';
import { CycleToolbar } from '../components/CycleToolbar.tsx';
import { Hint } from '../components/layout.tsx';
import { ReviewsFrame } from '../components/ReviewsFrame.tsx';
import { useGo } from '../components/useGo.ts';
import { useLastShown } from '../components/useLastShown.ts';
import { REVIEWS } from '../copy.ts';
import { reviewsHref } from '../model.ts';
import { useReviewsTab } from '../useReviewsTab.ts';
import { CalibrateDrawer } from './CalibrateDrawer.tsx';
import { CalibrationList } from './CalibrationList.tsx';
import { CalibrationTiles } from './CalibrationTiles.tsx';
import { DistributionCard } from './DistributionCard.tsx';
import { CellDrawer } from './CellDrawer.tsx';
import { PotentialGrid } from './PotentialGrid.tsx';

const C = REVIEWS.calibration;


export function CalibrationTab(): ReactNode {
  const { loaded, tabs, search } = useReviewsTab('calibration');
  const viewOnly = useViewOnly();
  const go = useGo();
  const details = useSearchOverlay('person');
  const cellOverlay = useSearchOverlay('cell');
  const shownPerson = useLastShown(details.value);
  const reasonId = useId();
  const [publishing, setPublishing] = useState(false);
  const { cycles, calibration } = loaded.data;

  if (calibration === null) {
    return (
      <ReviewsFrame tabs={tabs} current="calibration">
        {loaded.outOfDate ? <PageError variant="warning" /> : null}
        <PageEmpty
          title={C.empty.title}
          placeholder={{ kind: 'rows' }}
          action={
            <Button variant="quiet" data-tour="reviews.primary" onPress={() => go(reviewsHref({}, { tab: 'cycles' }))}>
              {C.empty.action}
            </Button>
          }
        />
      </ReviewsFrame>
    );
  }

  const { cycle } = calibration;
  const started = cycles.items.filter((c) => c.state !== 'draft');
  const canPublish = cycle.state === 'calibration';
  const graded = calibration.rows.filter((row) => !row.own && row.finalGrade !== null).length;
  // the table lists the people the tiles count: the admin's own review is held back from both (the first tile says so)
  const listed = calibration.rows.filter((row) => !row.own);
  const rows = search.show === 'todo' ? listed.filter((row) => row.finalGrade === null) : listed;
  // only `person` is added: `cycle` is a loader dependency, so a link that put the shown cycle in an address that had none would
  // read the page again (the pending page would replace it and the drawer) on a slow link
  const personHref = (id: string): string => reviewsHref(search, { tab: 'calibration', person: id });

  const action = canPublish ? (
    <Button variant="primary" data-tour="reviews.primary" onPress={() => setPublishing(true)} {...(graded === 0 ? { disabledReasonId: reasonId } : viewOnlyProps(viewOnly))}>
      <Icon name="check-circle" />
      {C.publish}
    </Button>
  ) : null;

  const todo = search.show === 'todo';
  return (
    <ReviewsFrame tabs={tabs} current="calibration" actions={action}>
      {loaded.outOfDate ? <PageError variant="warning" /> : null}
      {graded === 0 && canPublish ? <Hint id={reasonId}>{REVIEWS.cycles.advance.nothingToPublish}</Hint> : null}
      <Dash>
        <CycleToolbar label={C.filtersLabel} cycles={started} value={cycle.id} onChange={(id) => go(reviewsHref({ tab: 'calibration' }, { cycle: id }))} />
        <CalibrationTiles calibration={calibration} />
        <DashRow height="chart" columns="1-1">
          <DistributionCard calibration={calibration} picked="cycle" />
          <PotentialGrid calibration={calibration} onOpen={cellOverlay.open} />
        </DashRow>
        <DashRow height="chart" columns="1" tour="reviews.list">
          <CalibrationList
            rows={rows}
            scale={cycle.gradeScale}
            hrefOf={personHref}
            todo={todo}
            onShow={(show) => go(reviewsHref({ ...search, tab: 'calibration' }, { show: show === 'todo' ? 'todo' : undefined }))}
            onShowAll={() => go(reviewsHref({ ...search, tab: 'calibration', show: undefined }, {}))}
          />
        </DashRow>
      </Dash>
      <CellDrawer cell={cellOverlay.value} calibration={calibration} search={search} onOpenChange={cellOverlay.onOpenChange} />
      {/* one form for each person: opening another person starts from that person's own grade and note, never the last one's edits */}
      <CalibrateDrawer key={shownPerson ?? 'none'} id={details.value} calibration={calibration} onOpenChange={details.onOpenChange} onClose={details.close} />
      <AdvanceDialog cycleId={cycle.id} cycleName={cycle.name} from="calibration" counts={{ graded, withoutFinal: calibration.withoutFinal }} isOpen={publishing} onOpenChange={setPublishing} />
    </ReviewsFrame>
  );
}
