// Cycles (admins): the latest cycle's figures with how far each stage has got, every cycle in a table, the drawer for one
// cycle (`?detail=`) and the drawer that makes a new one (`?new=1`). The header's one primary action makes a cycle.
import type { WsReviewCycles, WsReviewCycleSummary } from '@pms/contracts/api';
import { Button, DataTable, Link, ProgressBar, StatTile } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate, istToday } from '../../format.ts';
import { CardGrid, PageEmpty, PageError, Section } from '../../shared/layout.tsx';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { CYCLE_COLUMNS } from './columns.ts';
import { CycleDrawer } from './cycleDrawer.tsx';
import { REVIEWS } from './copy.ts';
import { NewCycleDrawer } from './newCycle.tsx';
import { percentOf, reviewsHref, type ReviewsSearch, type ReviewsTab } from './model.ts';
import { ReviewsFrame, StageChip } from './parts.tsx';

export interface CyclesTabProps {
  data: WsReviewCycles;
  outOfDate: boolean;
  tabs: readonly ReviewsTab[];
  search: ReviewsSearch;
}

/** The count a cycle's stage is waiting on: self reviews while they are being written, and so on. */
function stageProgress(cycle: WsReviewCycleSummary): { done: number; total: number } {
  const { counts, state } = cycle;
  const done =
    state === 'draft' || state === 'self_review' ? counts.selfSubmitted : state === 'manager_review' ? counts.managerSubmitted : state === 'calibration' ? counts.graded : counts.acknowledged;
  return { done, total: counts.total };
}

export function CyclesTab({ data, outOfDate, tabs, search }: CyclesTabProps): ReactNode {
  const viewOnly = useViewOnly();
  const today = istToday();
  const details = useSearchOverlay('detail');
  const creating = useSearchOverlay('new');
  const open = (id: string): string => reviewsHref(search, { tab: 'cycles', detail: id, new: undefined });
  const latest = data.items.find((cycle) => cycle.state !== 'closed') ?? data.items[0];

  const create = (): void => creating.open('1');
  const action =
    data.items.length === 0 ? null : (
      <Button variant="primary" data-tour="reviews.primary" onPress={create} {...viewOnlyProps(viewOnly)}>
        {REVIEWS.cycles.create}
      </Button>
    );

  const cells: Record<string, (row: WsReviewCycleSummary) => ReactNode> = {
    name: (row) => row.name,
    stage: (row) => <StageChip state={row.state} />,
    period: (row) => REVIEWS.period(formatDate(row.periodFrom, { dense: true, today }), formatDate(row.periodTo, { dense: true, today })),
    progress: (row) => {
      const { done, total } = stageProgress(row);
      return <ProgressBar label={row.name} hideLabel size="sm" value={percentOf(done, total)} valueText={REVIEWS.cycles.progress(done, total)} />;
    },
    due: (row) =>
      REVIEWS.cycles.dues(row.selfDueOn === null ? null : formatDate(row.selfDueOn, { dense: true, today }), row.managerDueOn === null ? null : formatDate(row.managerDueOn, { dense: true, today })),
  };
  const columns = CYCLE_COLUMNS.map((column) => ({ ...column, cell: cells[column.id] ?? (() => null) }));

  const tiles =
    latest === undefined ? null : (
      <Section title={REVIEWS.cycles.tiles.label(latest.name)} note={<StageChip state={latest.state} />}>
        <CardGrid columns={4} dense>
          {(
            [
              [REVIEWS.cycles.tiles.people, latest.counts.total, null],
              [REVIEWS.cycles.tiles.self, latest.counts.selfSubmitted, latest.counts.total],
              [REVIEWS.cycles.tiles.manager, latest.counts.managerSubmitted, latest.counts.total],
              [REVIEWS.cycles.tiles.graded, latest.counts.graded, latest.counts.total],
            ] as const
          ).map(([label, value, total]) => (
            <StatTile
              key={label}
              label={label}
              value={value}
              countUp
              {...(total === null ? {} : { unit: REVIEWS.cycles.tiles.ofTotal(total) })}
              helper={
                <Link variant="standalone" href={open(latest.id)}>
                  {total === null ? REVIEWS.cycles.tiles.open : `${REVIEWS.cycles.tiles.share(percentOf(value, total))} · ${REVIEWS.cycles.tiles.open}`}
                </Link>
              }
            />
          ))}
        </CardGrid>
      </Section>
    );

  return (
    <ReviewsFrame tabs={tabs} current="cycles" actions={action}>
      {outOfDate ? <PageError variant="warning" /> : null}
      {data.items.length === 0 ? (
        <PageEmpty
          title={REVIEWS.cycles.empty.title}
          action={
            <Button variant="primary" data-tour="reviews.primary" onPress={create} {...viewOnlyProps(viewOnly)}>
              {REVIEWS.cycles.empty.action}
            </Button>
          }
        >
          {REVIEWS.cycles.empty.body}
        </PageEmpty>
      ) : (
        <>
          {tiles}
          <Section title={REVIEWS.cycles.heading} tour="reviews.list">
            <DataTable caption={REVIEWS.cycles.caption} columns={columns} rows={data.items} rowKey={(row) => row.id} rowHref={(row) => open(row.id)} />
          </Section>
        </>
      )}
      {/* one overlay at a time: an address that asks for both opens the new-cycle drawer alone */}
      <CycleDrawer id={creating.value === '1' ? undefined : details.value} summary={data.items.find((cycle) => cycle.id === details.value)} onOpenChange={details.onOpenChange} />
      {creating.value === '1' ? <NewCycleDrawer /> : null}
    </ReviewsFrame>
  );
}
