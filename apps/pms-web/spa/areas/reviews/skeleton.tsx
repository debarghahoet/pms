// Reviews while its read loads: the routes' `pendingComponent`s, which the router shows once a load has taken 300 ms. The
// page's own header and tabs, then the boxes of the tab's content (figures, a table or cards) with bars where the data's
// words will be, in the same boxes. Imported by ./area.ts, so it is in the eager bundle, not the chunk it stands in for.
import { Card, DataTable, KpiStrip, SkeletonBar } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page, Section, SkeletonCards } from '../../shared/layout.tsx';
import { useWorkspace } from '../../shared/workspace.ts';
import { Kpi } from '../_kit/Kpi.tsx';
import { Dash, DashRow } from '../_kit/dash.tsx';
import { FilterChip } from '../_kit/FilterChip.tsx';
import { CycleToolbar } from './components/CycleToolbar.tsx';
import { ChipRow, Note, Stack } from './components/layout.tsx';
import { ReviewsFrame } from './components/ReviewsFrame.tsx';
import { CYCLE_COLUMNS, GRADE_COLUMNS, TEAM_COLUMNS } from './columns.ts';
import { REVIEWS } from './copy.ts';
import { MineTiles } from './mine/MineTiles.tsx';
import { currentTab, tabsFor } from './model.ts';
import reviewStyles from './review/review.module.css';

const reviewsApi = getRouteApi('/signed-in/reviews');

const NO_CELL = () => null;

/** Lines of text-height bars where a card's words will be, hidden from a screen reader. */
function SkeletonLines({ lines }: { lines: readonly `${number}%`[] }): ReactNode {
  return (
    <div aria-hidden="true">
      <Stack>
        {lines.map((width, index) => (
          <Note key={index}>
            <SkeletonBar width={width} />
          </Note>
        ))}
      </Stack>
    </div>
  );
}

/** A card whose heading is known before its data: the heading, then lines where its words will be. */
function HeadedCard({ heading, lines }: { heading: string; lines: readonly `${number}%`[] }): ReactNode {
  return (
    <Card headingLevel={2} heading={heading}>
      <SkeletonLines lines={lines} />
    </Card>
  );
}

export function ReviewsPending(): ReactNode {
  const search = reviewsApi.useSearch();
  const { session } = useWorkspace();
  const tabs = tabsFor(session.capabilities);
  const current = currentTab(search, tabs);
  const manager = session.capabilities.includes('workspace.manager') || session.capabilities.includes('workspace.admin');
  const tiles = (labels: readonly string[]) => <KpiStrip>{labels.map((label) => <Kpi key={label} label={label} value={0} helper="" loading />)}</KpiStrip>;
  let body: ReactNode;
  const cycleToolbar = (label: string, start?: ReactNode) => <CycleToolbar label={label} cycles={[]} value="" onChange={NO_CELL} {...(start === undefined ? {} : { start })} />;
  if (current === 'team') {
    body = (
      <>
        {cycleToolbar(REVIEWS.team.filtersLabel, <FilterChip label={REVIEWS.team.show} value={REVIEWS.team.showAll} icon="filter" options={[]} onChange={NO_CELL} />)}
        {tiles([REVIEWS.team.tiles.selfIn, REVIEWS.team.tiles.toWrite, REVIEWS.team.tiles.written])}
        <DataTable caption={REVIEWS.team.caption} columns={TEAM_COLUMNS.map((column) => ({ ...column, cell: NO_CELL }))} rows={[]} rowKey={() => ''} loading />
      </>
    );
  } else if (current === 'cycles') {
    body = (
      <>
        <Section title={REVIEWS.cycles.tiles.loading} note={<SkeletonBar width="20%" />}>
          {tiles([REVIEWS.cycles.tiles.people, REVIEWS.cycles.tiles.self, REVIEWS.cycles.tiles.manager, REVIEWS.cycles.tiles.graded])}
        </Section>
        <Section title={REVIEWS.cycles.heading}>
          <DataTable caption={REVIEWS.cycles.caption} columns={CYCLE_COLUMNS.map((column) => ({ ...column, cell: NO_CELL }))} rows={[]} rowKey={() => ''} loading />
        </Section>
      </>
    );
  } else if (current === 'calibration') {
    body = (
      <Dash>
        {cycleToolbar(REVIEWS.calibration.filtersLabel)}
        {tiles([REVIEWS.calibration.tiles.inCycle, REVIEWS.calibration.tiles.graded, REVIEWS.calibration.tiles.proposed, REVIEWS.calibration.tiles.published])}
        <DashRow height="chart" columns="1-1">
          <Card as="section" fixed icon="chart" heading={REVIEWS.calibration.distribution.heading}>
            <SkeletonBar width="100%" />
          </Card>
          <Card as="section" fixed icon="grid" heading={REVIEWS.calibration.grid.heading}>
            <SkeletonBar width="100%" />
          </Card>
        </DashRow>
        <DashRow height="panel" columns="1">
          <Card as="section" fixed icon="users" heading={REVIEWS.calibration.table.heading}>
            <SkeletonBar width="100%" />
          </Card>
        </DashRow>
      </Dash>
    );
  } else if (current === 'grades') {
    body = (
      <Section title={REVIEWS.grades.heading} note={`${REVIEWS.grades.note} ${REVIEWS.grades.best}.`}>
        <DataTable caption={REVIEWS.grades.caption} density="compact" columns={GRADE_COLUMNS.map((column) => ({ ...column, cell: NO_CELL }))} rows={[]} rowKey={() => ''} loading />
      </Section>
    );
  } else {
    body = (
      <>
        <MineTiles items={null} team={manager ? null : undefined} today="" />
        <Section title={REVIEWS.mine.heading}>
          <SkeletonCards count={2} columns={2} />
        </Section>
      </>
    );
  }
  return (
    <ReviewsFrame tabs={tabs} current={current} busy>
      {body}
    </ReviewsFrame>
  );
}

/**
 * One review while it loads: its header with the back link and a chip-high status row, the summary card and the self
 * review's section on one side, and the period's four cards, stacked, on the other: each with the heading it will have.
 */
export function ReviewPending(): ReactNode {
  const R = REVIEWS.review;
  return (
    <Page title={R.title} back={{ href: '/reviews', label: R.back }} status={<ChipRow />} busy>
      <div className={reviewStyles.layout}>
        <Stack gap="section">
          <HeadedCard heading={R.summary.heading} lines={['50%', '40%', '60%', '35%', '35%']} />
          <Section title={R.self.heading}>
            <SkeletonLines lines={['70%', '55%']} />
          </Section>
        </Stack>
        <Stack as="aside" aria-label={R.context.heading} gap="section">
          <HeadedCard heading={R.context.goals.heading} lines={['70%', '50%']} />
          <HeadedCard heading={R.context.targets.heading} lines={['60%']} />
          <HeadedCard heading={R.context.feedback.heading} lines={['65%']} />
          <HeadedCard heading={R.context.history.heading} lines={['55%']} />
        </Stack>
      </div>
    </Page>
  );
}
