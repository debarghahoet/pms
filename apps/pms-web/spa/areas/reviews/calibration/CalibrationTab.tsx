// Calibration (admins): every review of a cycle with its proposed and final grade, the distribution of grades against what
// the scale expects, the grid of performance against potential, and the drawer (`?person=`) where a final grade and
// potential are set with a note. The header's one primary action publishes the grades.
import { Button } from '@pms/ui';
import { type ReactNode, useId, useState } from 'react';
import { PageEmpty, PageError, Section } from '../../../shared/layout.tsx';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { AdvanceDialog } from '../components/AdvanceDialog.tsx';
import { FilterBar } from '../components/fields.tsx';
import { Muted, Stack } from '../components/layout.tsx';
import { ReviewsFrame } from '../components/ReviewsFrame.tsx';
import { useGo } from '../components/useGo.ts';
import { useLastShown } from '../components/useLastShown.ts';
import { REVIEWS } from '../copy.ts';
import { reviewsHref } from '../model.ts';
import { useReviewsTab } from '../useReviewsTab.ts';
import { CalibrateDrawer } from './CalibrateDrawer.tsx';
import { CalibrationTable } from './CalibrationTable.tsx';
import { CalibrationTiles } from './CalibrationTiles.tsx';
import { DistributionSection } from './DistributionSection.tsx';
import { PerformanceGrid } from './PerformanceGrid.tsx';

const C = REVIEWS.calibration;

export function CalibrationTab(): ReactNode {
  const { loaded, tabs, search } = useReviewsTab('calibration');
  const viewOnly = useViewOnly();
  const go = useGo();
  const details = useSearchOverlay('person');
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
          action={
            <Button variant="primary" data-tour="reviews.primary" onPress={() => go(reviewsHref({}, { tab: 'cycles' }))}>
              {C.empty.action}
            </Button>
          }
        >
          {C.empty.body}
        </PageEmpty>
      </ReviewsFrame>
    );
  }

  const { cycle } = calibration;
  const started = cycles.items.filter((c) => c.state !== 'draft');
  const canPublish = cycle.state === 'calibration';
  const graded = calibration.rows.filter((row) => !row.own && row.finalGrade !== null).length;
  const rows = search.show === 'todo' ? calibration.rows.filter((row) => row.finalGrade === null && !row.own) : calibration.rows;
  const personHref = (id: string): string => reviewsHref(search, { tab: 'calibration', cycle: cycle.id, person: id });

  const action = canPublish ? (
    <Button variant="primary" data-tour="reviews.primary" onPress={() => setPublishing(true)} {...(graded === 0 ? { disabledReasonId: reasonId } : viewOnlyProps(viewOnly))}>
      {C.publish}
    </Button>
  ) : null;

  return (
    <ReviewsFrame tabs={tabs} current="calibration" actions={action}>
      {loaded.outOfDate ? <PageError variant="warning" /> : null}
      {graded === 0 && canPublish ? <Muted id={reasonId}>{REVIEWS.cycles.advance.nothingToPublish}</Muted> : null}
      <FilterBar
        label={C.filtersLabel}
        cycle={
          started.length > 1
            ? { label: C.cycle, items: started.map((c) => ({ id: c.id, name: `${c.name} (${REVIEWS.stage[c.state]})` })), value: cycle.id, onChange: (id) => go(reviewsHref({ tab: 'calibration' }, { cycle: id })) }
            : undefined
        }
        show={{
          label: REVIEWS.team.show,
          items: [
            { id: 'all', name: C.table.filter.all },
            { id: 'todo', name: C.table.filter.todo },
          ],
          value: search.show ?? 'all',
          onChange: (id) => go(reviewsHref({ ...search, tab: 'calibration' }, { show: id === 'todo' ? 'todo' : undefined })),
        }}
      />
      <CalibrationTiles calibration={calibration} search={search} canPublish={canPublish} />
      <Stack gap="section">
        <DistributionSection calibration={calibration} />
        <PerformanceGrid calibration={calibration} hrefOf={personHref} />
      </Stack>
      <Section title={C.table.heading} note={C.table.note} tour="reviews.list">
        <CalibrationTable
          rows={rows}
          scale={cycle.gradeScale}
          hrefOf={personHref}
          empty={
            <PageEmpty title={REVIEWS.team.noMatch.title} level={3} action={<Button onPress={() => go(reviewsHref({ ...search, tab: 'calibration', show: undefined }, {}))}>{REVIEWS.team.noMatch.action}</Button>}>
              {C.tiles.allSet}
            </PageEmpty>
          }
        />
      </Section>
      {/* one form for each person: opening another person starts from that person's own grade and note, never the last one's edits */}
      <CalibrateDrawer key={shownPerson ?? 'none'} id={details.value} calibration={calibration} onOpenChange={details.onOpenChange} onClose={details.close} />
      <AdvanceDialog cycleId={cycle.id} cycleName={cycle.name} from="calibration" counts={{ graded, withoutFinal: calibration.withoutFinal }} isOpen={publishing} onOpenChange={setPublishing} />
    </ReviewsFrame>
  );
}
