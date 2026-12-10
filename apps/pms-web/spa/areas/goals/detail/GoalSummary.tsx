// The top of a goal's details: the summary strip (owner, quarter, progress, status, last update; none of it cut off), what the approval is waiting
// on, where it aligns and its description. One status chip: a goal under way shows how it is going, the others where they are.
import type { WsOkrObjectiveDetail } from '@pms/contracts/api';
import { InlineMessage, PlainText, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { kindOf, PersonCell } from '../components/cells.tsx';
import { BAR_TONE, StagePill, StatusPill } from '../components/chips.tsx';
import { Muted } from '../components/text.tsx';
import { GOALS } from '../copy.ts';
import { updatedOn } from '../model.ts';
import { Block } from './Block.tsx';
import { DrawerSummary } from './DrawerSummary.tsx';
import { HopButton } from './HopButton.tsx';

export function GoalSummary({ detail, onHop }: { detail: WsOkrObjectiveDetail; onHop: (id: string) => void }): ReactNode {
  const o = detail.objective;
  const returned = o.state === 'draft' && o.approvalState === 'returned' && o.decisionNote !== null;
  return (
    <Block>
      <DrawerSummary
        aria-label={GOALS.drawer.summaryLabel}
        columns={[
          { id: 'owner', label: GOALS.drawer.owner, value: <PersonCell name={o.owner.displayName} /> },
          { id: 'period', label: GOALS.drawer.period, value: GOALS.period(o.periodKey) },
          { id: 'progress', label: GOALS.drawer.progress, value: GOALS.drawer.progressText(o.progress), bar: { value: o.progress, label: GOALS.drawer.progress, tone: BAR_TONE[o.status] } },
          { id: 'status', label: GOALS.drawer.status, value: o.state === 'active' ? <StatusPill status={o.status} /> : <StagePill goal={o} /> },
          { id: 'updated', label: GOALS.drawer.updated, value: updatedOn(o.updatedAt) },
        ]}
      />
      {returned ? <InlineMessage variant="warning">{GOALS.drawer.returnedNote(o.decidedBy?.displayName ?? '', o.decisionNote ?? '')}</InlineMessage> : null}
      {o.state === 'draft' && o.approvalState === 'submitted' ? <InlineMessage variant="info">{GOALS.drawer.waiting}</InlineMessage> : null}
      {o.state === 'draft' && o.approvalState !== 'submitted' && !returned ? <InlineMessage variant="info">{GOALS.drawer.draftNote}</InlineMessage> : null}
      <SummaryList
        items={[
          { term: GOALS.drawer.kind, value: kindOf(o) },
          ...(o.level === 'individual' ? [{ term: GOALS.drawer.weight, value: GOALS.drawer.weightValue(o.weight), ...(detail.weight === null ? {} : { help: GOALS.drawer.weightLeft(detail.weight.remaining) }) }] : []),
          { term: GOALS.drawer.alignedTo, value: detail.parent === null ? GOALS.drawer.notAligned : <HopButton id={detail.parent.id} onHop={onHop}>{detail.parent.title}</HopButton> },
          { term: GOALS.drawer.createdBy, value: o.createdBy.displayName },
        ]}
      />
      <Block title={GOALS.drawer.description}>{o.description.trim() === '' ? <Muted as="p">{GOALS.drawer.noDescription}</Muted> : <PlainText text={o.description} />}</Block>
    </Block>
  );
}
