// The review page's three written parts, each a titled section that holds a form when the person may write it and the text
// as read-only otherwise: the self review, the manager's assessment and the final result.
import type { WsReviewDetail } from '@pms/contracts/api';
import { InlineMessage, Link } from '@pms/ui';
import type { ReactNode } from 'react';
import { Section } from '../../../shared/layout.tsx';
import { Stack } from '../components/layout.tsx';
import { REVIEWS } from '../copy.ts';
import { reviewsHref, stageIndex } from '../model.ts';
import { ManagerForm } from './forms/ManagerForm.tsx';
import { SelfForm } from './forms/SelfForm.tsx';
import { ManagerView } from './views/ManagerView.tsx';
import { ResultView } from './views/ResultView.tsx';
import { SelfView } from './views/SelfView.tsx';

const R = REVIEWS.review;

export interface SectionProps {
  detail: WsReviewDetail;
  /** An admin viewing as someone: every form is replaced by the text. */
  viewOnly: boolean;
}

/** The self review: the form for its writer while it is open, the text otherwise. */
export function SelfSection({ detail, viewOnly }: SectionProps): ReactNode {
  const open = detail.can.writeSelf && !viewOnly;
  const { viewer, cycle } = detail;
  return (
    <Section title={R.self.heading} note={open ? R.self.note : undefined}>
      {open ? (
        <SelfForm detail={detail} />
      ) : (
        <Stack>
          {viewer.self && stageIndex(cycle.state) < stageIndex('self_review') && detail.self === null ? <InlineMessage variant="info">{R.notOpen.self}</InlineMessage> : null}
          <SelfView detail={detail} />
        </Stack>
      )}
    </Section>
  );
}

/** The manager's assessment: the form for the recorded manager while it is open, the text otherwise. */
export function ManagerSection({ detail, viewOnly }: SectionProps): ReactNode {
  const open = detail.can.writeManager && !viewOnly;
  const { viewer, cycle } = detail;
  return (
    <Section title={viewer.self ? R.manager.yourManager : R.manager.heading} note={open ? R.manager.note : undefined}>
      {open ? (
        <ManagerForm detail={detail} />
      ) : (
        <Stack>
          {viewer.recordedManager && stageIndex(cycle.state) < stageIndex('manager_review') && detail.assessment === null && !viewOnly ? <InlineMessage variant="info">{R.notOpen.manager}</InlineMessage> : null}
          <ManagerView detail={detail} />
        </Stack>
      )}
    </Section>
  );
}

/** The final result, with the way on to setting it for an admin. */
export function ResultSection({ detail }: { detail: WsReviewDetail }): ReactNode {
  return (
    <Section title={R.result.heading}>
      <Stack>
        <ResultView detail={detail} />
        {detail.can.calibrate ? (
          <Link variant="standalone" href={reviewsHref({}, { tab: 'calibration', cycle: detail.cycle.id, person: detail.id })} goTo>
            {R.result.setIt}
          </Link>
        ) : null}
      </Stack>
    </Section>
  );
}
