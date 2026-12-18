// The slot at the top of My KPIs: one line when a manager has asked for self feedback, and nothing (no space) otherwise. It reads the
// same cached read as the Self feedback page; where the page's route has read it already, the line is there from the first frame.
import { InlineMessage, Link } from '@pms/ui';
import type { ReactNode } from 'react';
import { SELF_FEEDBACK as COPY } from '../copy.ts';
import { useMine } from '../queries.ts';

export function SelfFeedbackBanner(): ReactNode {
  const read = useMine();
  const open = read.data?.open ?? null;
  if (open === null) return null;
  return (
    <InlineMessage
      variant="info"
      actions={
        <Link variant="standalone" href="/self-feedback?form=answer">
          {COPY.banner.answer}
        </Link>
      }
    >
      {COPY.banner.asked(open.requestedBy?.displayName ?? '')}
    </InlineMessage>
  );
}
