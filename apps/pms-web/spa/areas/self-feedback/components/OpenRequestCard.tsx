// The main job when a manager has asked: who asked, their note, and the button that answers. Drawn from the page's data, so it is there
// from the first frame.
import type { PilotSelfFeedback } from '@pms/contracts/api';
import { Button, Card } from '@pms/ui';
import type { ReactNode } from 'react';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { SELF_FEEDBACK as COPY } from '../copy.ts';

export function OpenRequestCard({ request }: { request: PilotSelfFeedback }): ReactNode {
  const overlay = useSearchOverlay('form');
  const viewOnly = useViewOnly();
  const by = request.requestedBy?.displayName ?? '';
  return (
    <Card
      as="section"
      icon="message"
      heading={COPY.open.heading(by)}
      description={request.requestedAt === null ? undefined : COPY.open.asked(request.requestedAt)}
      footer={
        <Button variant="primary" {...viewOnlyProps(viewOnly)} onPress={() => overlay.open('answer')}>
          {COPY.actions.answer}
        </Button>
      }
    >
      <p>{request.requestNote ?? COPY.open.noNote}</p>
    </Card>
  );
}
