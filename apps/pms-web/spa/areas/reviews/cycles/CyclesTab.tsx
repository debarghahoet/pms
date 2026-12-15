// Cycles (admins): the latest cycle's figures with how far each stage has got, every cycle in a table, the drawer for one
// cycle (`?detail=`) and the drawer that makes a new one (`?new=1`). The header's one primary action makes a cycle.
import { Button, Card } from '@pms/ui';
import type { ReactNode } from 'react';
import { istToday } from '../../../format.ts';
import { DashRow } from '../../_kit/dash.tsx';
import { usePaged } from '../../_kit/paging.tsx';
import { PageEmpty, PageError } from '../../../shared/layout.tsx';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useOverlayTarget } from '../../../shared/useOverlayTarget.ts';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { ReviewsFrame } from '../components/ReviewsFrame.tsx';
import { CYCLE_COLUMNS } from '../columns.ts';
import { REVIEWS } from '../copy.ts';
import { reviewsHref } from '../model.ts';
import { useReviewsTab } from '../useReviewsTab.ts';
import { CycleDrawer } from './CycleDrawer.tsx';
import { CyclesTable } from './CyclesTable.tsx';
import { CycleTiles } from './CycleTiles.tsx';
import { NewCycleDrawer } from './NewCycleDrawer.tsx';

export function CyclesTab(): ReactNode {
  const { loaded, tabs, search } = useReviewsTab('cycles');
  const viewOnly = useViewOnly();
  const details = useSearchOverlay('detail');
  const creating = useSearchOverlay('new');
  // the new-cycle drawer stays mounted as it closes, so it slides out; each opening starts clean
  const newCycle = useOverlayTarget(creating.value === '1' ? true : null);
  const cycles = loaded.data.items;
  const latest = cycles.find((cycle) => cycle.state !== 'closed') ?? cycles[0];
  // every cycle there ever was is a table of ten to a page, whatever the number
  const paged = usePaged(cycles, 10, 'cycles', REVIEWS.calibration.table.page);
  const open = (id: string): string => reviewsHref(search, { tab: 'cycles', detail: id, new: undefined });

  const create = (label: string): ReactNode => (
    <Button variant="primary" data-tour="reviews.primary" onPress={() => creating.open('1')} {...viewOnlyProps(viewOnly)}>
      {label}
    </Button>
  );

  return (
    <ReviewsFrame tabs={tabs} current="cycles" actions={create(REVIEWS.cycles.create)}>
      {loaded.outOfDate ? <PageError variant="warning" /> : null}
      {latest === undefined ? (
        <PageEmpty title={REVIEWS.cycles.empty.title} placeholder={{ kind: 'table', columns: CYCLE_COLUMNS }} />
      ) : (
        <>
          <CycleTiles cycle={latest} href={open(latest.id)} />
          <DashRow height="chart" columns="1" tour="reviews.list">
            <Card as="section" fixed icon="cycle" heading={REVIEWS.cycles.heading} footer={paged.pager}>
              <CyclesTable rows={paged.rows} today={istToday()} hrefOf={open} />
            </Card>
          </DashRow>
        </>
      )}
      {/* one overlay at a time: an address that asks for both opens the new-cycle drawer alone */}
      <CycleDrawer id={creating.value === '1' ? undefined : details.value} summary={cycles.find((cycle) => cycle.id === details.value)} onOpenChange={details.onOpenChange} />
      {newCycle.shown === undefined ? null : <NewCycleDrawer key={newCycle.key} />}
    </ReviewsFrame>
  );
}
