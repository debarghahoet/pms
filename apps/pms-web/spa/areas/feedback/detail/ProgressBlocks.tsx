// What the manager chain sees of a request: how many reviewers have answered, and each reviewer's state.
import type { WsFeedbackDetail } from '@pms/contracts/api';
import { ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { Block } from '../common/Block.tsx';
import { ReviewerList, ReviewerRow } from '../common/ReviewerRow.tsx';
import { ReviewerStateChip } from '../common/StateChips.tsx';
import text from '../common/text.module.css';
import { FEEDBACK } from '../copy.ts';

type Progress = NonNullable<WsFeedbackDetail['progress']>;

export function ProgressBlock({ progress }: { progress: Progress }): ReactNode {
  return (
    <Block title={FEEDBACK.drawer.progress}>
      <ProgressBar
        label={FEEDBACK.drawer.progress}
        value={progress.invited === 0 ? 0 : (progress.submitted / progress.invited) * 100}
        valueText={FEEDBACK.drawer.progressText(progress.submitted, progress.invited)}
        hideLabel
      />
      {progress.declined > 0 ? <p className={text.muted}>{FEEDBACK.drawer.declinedNote(progress.declined)}</p> : null}
    </Block>
  );
}

export function ReviewersBlock({ detail }: { detail: WsFeedbackDetail }): ReactNode {
  return (
    <Block title={FEEDBACK.drawer.reviewers}>
      {detail.reviewers.length === 0 ? (
        <p className={text.muted}>{FEEDBACK.drawer.noReviewers}</p>
      ) : (
        <ReviewerList label={FEEDBACK.drawer.reviewers}>
          {detail.reviewers.map((reviewer) => (
            <ReviewerRow key={reviewer.person.id} name={reviewer.person.displayName} sub={FEEDBACK.drawer.reviewerSub(FEEDBACK.relationship[reviewer.relationship], reviewer.declineReason)}>
              <ReviewerStateChip state={reviewer.state} requestState={detail.state} dueOn={detail.dueOn} />
            </ReviewerRow>
          ))}
        </ReviewerList>
      )}
    </Block>
  );
}
