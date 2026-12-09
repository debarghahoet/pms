// The top of a goal's details: its stage and status, what the approval is waiting on, its progress, who owns it and where it
// aligns, and its description. The progress bar carries its figure as text.
import type { WsOkrObjectiveDetail } from '@pms/contracts/api';
import { InlineMessage, PlainText, ProgressBar, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { PersonCell } from '../components/cells.tsx';
import { BAR_TONE, StagePill, StatusPill } from '../components/chips.tsx';
import { Muted } from '../components/text.tsx';
import { GOALS } from '../copy.ts';
import { shortDate } from '../model.ts';
import { Block } from './Block.tsx';
import { HopButton } from './HopButton.tsx';
import styles from './detail.module.css';

export function GoalSummary({ detail, onHop }: { detail: WsOkrObjectiveDetail; onHop: (id: string) => void }): ReactNode {
  const o = detail.objective;
  const returned = o.state === 'draft' && o.approvalState === 'returned' && o.decisionNote !== null;
  return (
    <Block>
      <div className={styles.chips}>
        <StagePill goal={o} />
        {o.state === 'active' || o.state === 'closed' ? <StatusPill status={o.status} /> : null}
      </div>
      {returned ? <InlineMessage variant="warning">{GOALS.drawer.returnedNote(o.decidedBy?.displayName ?? '', o.decisionNote ?? '')}</InlineMessage> : null}
      {o.state === 'draft' && o.approvalState === 'submitted' ? <InlineMessage variant="info">{GOALS.drawer.waiting}</InlineMessage> : null}
      {o.state === 'draft' && o.approvalState !== 'submitted' && !returned ? <InlineMessage variant="info">{GOALS.drawer.draftNote}</InlineMessage> : null}
      <ProgressBar label={GOALS.drawer.progress} value={o.progress} valueText={GOALS.drawer.progressText(o.progress)} tone={BAR_TONE[o.status]} />
      <SummaryList
        items={[
          { term: GOALS.drawer.owner, value: <PersonCell name={o.owner.displayName} /> },
          { term: GOALS.drawer.period, value: GOALS.drawer.quarterLine(GOALS.period(o.periodKey), shortDate(o.periodFrom), shortDate(o.periodTo)) },
          ...(o.level === 'individual' ? [{ term: GOALS.drawer.weight, value: GOALS.drawer.weightValue(o.weight), ...(detail.weight === null ? {} : { help: GOALS.drawer.weightLeft(detail.weight.remaining) }) }] : []),
          { term: GOALS.drawer.alignedTo, value: detail.parent === null ? GOALS.drawer.notAligned : <HopButton id={detail.parent.id} onHop={onHop}>{detail.parent.title}</HopButton> },
          { term: GOALS.drawer.createdBy, value: o.createdBy.displayName },
        ]}
      />
      <Block title={GOALS.drawer.description}>{o.description.trim() === '' ? <Muted as="p">{GOALS.drawer.noDescription}</Muted> : <PlainText text={o.description} />}</Block>
    </Block>
  );
}
