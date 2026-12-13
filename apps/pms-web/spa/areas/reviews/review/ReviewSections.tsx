// The review page's three written parts, each a titled section that shows the text as read-only and, to the person who may write it, a
// button that opens the form in a drawer: the self review, the manager's assessment and the final result.
import type { WsReviewDetail } from '@pms/contracts/api';
import { Button, Drawer, InlineMessage, Link } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { Section } from '../../../shared/layout.tsx';
import { STEP_SHEET } from '../../_kit/StepBody.tsx';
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

/**
 * The button of a section whose form the person may write, and the drawer it opens. The form is the drawer's children and the drawer
 * mounts them only while it is open, so each opening starts from what was last saved. It stays in the page after a send, so it can leave. `label` is the button's: "Write …" first, "Edit …"
 * once there is a draft.
 */
function useWriteInDrawer({ label, title, form }: { label: string; title: string; form: (close: () => void) => ReactNode }): { button: ReactNode; drawer: ReactNode } {
  const [open, setOpen] = useState(false);
  return {
    button: (
      <Button variant="primary" onPress={() => setOpen(true)}>
        {label}
      </Button>
    ),
    drawer: (
      <Drawer title={title} size="lg" fill className={STEP_SHEET} isOpen={open} onOpenChange={setOpen}>
        {form(() => setOpen(false))}
      </Drawer>
    ),
  };
}

/** The self review: its text, read-only, and for its writer while it is open the button that opens the form. */
export function SelfSection({ detail, viewOnly }: SectionProps): ReactNode {
  const open = detail.can.writeSelf && !viewOnly;
  const { viewer, cycle } = detail;
  const write = useWriteInDrawer({ label: detail.self === null ? R.self.write : R.self.edit, title: R.self.heading, form: (close) => <SelfForm detail={detail} onSent={close} /> });
  return (
    <Section title={R.self.heading} note={open ? R.self.note : undefined} {...(open ? { action: write.button } : {})}>
      <Stack>
        {viewer.self && stageIndex(cycle.state) < stageIndex('self_review') && detail.self === null ? <InlineMessage variant="info">{R.notOpen.self}</InlineMessage> : null}
        <SelfView detail={detail} />
      </Stack>
      {write.drawer}
    </Section>
  );
}

/** The manager's assessment: its text, read-only, and for the recorded manager while it is open the button that opens the form. */
export function ManagerSection({ detail, viewOnly }: SectionProps): ReactNode {
  const open = detail.can.writeManager && !viewOnly;
  const { viewer, cycle } = detail;
  const write = useWriteInDrawer({ label: detail.assessment === null ? R.manager.write : R.manager.edit, title: R.manager.heading, form: (close) => <ManagerForm detail={detail} onSent={close} /> });
  return (
    <Section title={viewer.self ? R.manager.yourManager : R.manager.heading} note={open ? R.manager.note : undefined} {...(open ? { action: write.button } : {})}>
      <Stack>
        {viewer.recordedManager && stageIndex(cycle.state) < stageIndex('manager_review') && detail.assessment === null && !viewOnly ? <InlineMessage variant="info">{R.notOpen.manager}</InlineMessage> : null}
        <ManagerView detail={detail} />
      </Stack>
      {write.drawer}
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
