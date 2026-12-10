// What a cycle's drawer shows: its stage and dates, how far each stage has got, who is in it and what each has done, and the
// form that gives chosen people more time. The summary the list already had stands in until the cycle's own read arrives.
import type { WsReviewCycleDetail, WsReviewCycleSummary } from '@pms/contracts/api';
import { DataTable, InlineMessage, ProgressBar, SkeletonBar, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate } from '../../../format.ts';
import { StageChip } from '../components/chips.tsx';
import { DrawerSection } from '../components/fields.tsx';
import { Stack } from '../components/layout.tsx';
import { PersonCell } from '../components/PersonCell.tsx';
import { REVIEWS } from '../copy.ts';
import { percentOf } from '../model.ts';
import { ExtendForm } from './ExtendForm.tsx';
import { StateChip } from '../../../shared/status/StateChip.tsx';

const D = REVIEWS.cycles.drawer;

export interface CycleBodyProps {
  /** The cycle's own read, or null while it loads. */
  detail: WsReviewCycleDetail | null;
  summary: WsReviewCycleSummary | undefined;
  today: string;
  viewOnly: boolean;
}

const dateWords = (date: string | null, today: string): string => (date === null ? REVIEWS.noDue : formatDate(date, { today }));
const Done = ({ done }: { done: boolean }): ReactNode => (done ? <StateChip kind="reviewStep" state="submitted">{D.done}</StateChip> : <StateChip kind="reviewStep" state="waiting">{D.waiting}</StateChip>);

export function CycleBody({ detail, summary, today, viewOnly }: CycleBodyProps): ReactNode {
  const cycle = detail?.cycle ?? summary;
  const counts = detail?.counts ?? summary?.counts;
  const bar = (label: string, done: number): ReactNode => (
    <ProgressBar label={label} value={percentOf(done, counts?.total ?? 0)} valueText={REVIEWS.cycles.progress(done, counts?.total ?? 0)} />
  );
  return (
    <Stack gap="section">
      <SummaryList
        items={[
          { term: D.stage, value: cycle ? <StageChip state={cycle.state} /> : <SkeletonBar width="30%" /> },
          { term: D.period, value: cycle ? REVIEWS.period(formatDate(cycle.periodFrom, { today }), formatDate(cycle.periodTo, { today })) : <SkeletonBar width="50%" /> },
          { term: D.selfDue, value: cycle ? dateWords(cycle.selfDueOn, today) : <SkeletonBar width="40%" /> },
          { term: D.managerDue, value: cycle ? dateWords(cycle.managerDueOn, today) : <SkeletonBar width="40%" /> },
        ]}
      />
      {counts === undefined ? null : (
        <Stack>
          {bar(REVIEWS.cycles.tiles.self, counts.selfSubmitted)}
          {bar(REVIEWS.cycles.tiles.manager, counts.managerSubmitted)}
          {bar(REVIEWS.cycles.tiles.graded, counts.graded)}
        </Stack>
      )}
      <DrawerSection title={D.people} note={D.peopleNote}>
        <DataTable
          caption={D.peopleCaption}
          density="compact"
          loading={detail === null}
          rows={detail?.people ?? []}
          rowKey={(row) => row.id}
          empty={<InlineMessage variant="info">{D.empty}</InlineMessage>}
          columns={[
            { id: 'person', header: D.columns.person, width: '34%', cell: (row) => <PersonCell name={row.subject.displayName} /> },
            // the manager has a column of its own: who writes each assessment is read down it, not under a name
            { id: 'manager', header: D.columns.manager, width: '26%', cell: (row) => row.manager?.displayName ?? D.noManager },
            { id: 'self', header: D.columns.self, width: '20%', cell: (row) => <Done done={row.selfSubmitted} /> },
            { id: 'assessment', header: D.columns.assessment, width: '20%', cell: (row) => <Done done={row.managerSubmitted} /> },
          ]}
        />
      </DrawerSection>
      {detail === null ? null : <ExtendForm key={`${detail.cycle.id}:${detail.cycle.state}`} detail={detail} today={today} viewOnly={viewOnly} />}
    </Stack>
  );
}
