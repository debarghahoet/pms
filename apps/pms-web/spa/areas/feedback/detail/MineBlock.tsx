// The signed-in reviewer's own part of a request: their state, when they submitted, and why they declined.
import type { WsFeedbackDetail } from '@pms/contracts/api';
import { InlineMessage } from '@pms/ui';
import type { ReactNode } from 'react';
import { Block } from '../common/Block.tsx';
import { ReviewerStateChip } from '../common/StateChips.tsx';
import text from '../common/text.module.css';
import { FEEDBACK } from '../copy.ts';
import { formatEventDate } from '../../../format.ts';
import styles from './detail.module.css';

export function MineBlock({ detail, mine }: { detail: WsFeedbackDetail; mine: NonNullable<WsFeedbackDetail['mine']> }): ReactNode {
  return (
    <Block title={FEEDBACK.drawer.yourAnswer}>
      <div className={styles.chips}>
        <ReviewerStateChip state={mine.state} requestState={detail.state} dueOn={detail.dueOn} />
        {mine.submittedAt === null ? null : <span className={text.muted}>{FEEDBACK.drawer.submittedAt(formatEventDate(mine.submittedAt))}</span>}
      </div>
      {mine.state === 'pending' && detail.state === 'open' ? <p className={text.muted}>{FEEDBACK.drawer.notStarted}</p> : null}
      {mine.withheld ? <InlineMessage variant="info">{FEEDBACK.drawer.withheld}</InlineMessage> : null}
      {mine.declineReason === null ? null : <p className={text.muted}>{FEEDBACK.drawer.declinedReason(mine.declineReason)}</p>}
    </Block>
  );
}
