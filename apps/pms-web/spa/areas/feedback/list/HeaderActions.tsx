// The header's actions: Give feedback beside the one primary, New request, and for an admin the question settings.
// Writes are disabled (with the reason) while viewing as someone.
import { Button, Link } from '@pms/ui';
import type { ReactNode } from 'react';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useFeedbackRoles } from '../common/useFeedbackRoles.ts';
import { FEEDBACK } from '../copy.ts';

export function HeaderActions(): ReactNode {
  const { admin } = useFeedbackRoles();
  const viewOnly = useViewOnly();
  const compose = useSearchOverlay('new');
  return (
    <>
      {admin ? (
        <Link variant="standalone" href="/feedback/settings">
          {FEEDBACK.actions.settings}
        </Link>
      ) : null}
      <Button {...viewOnlyProps(viewOnly)} onPress={() => compose.open('feedback')}>
        {FEEDBACK.actions.give}
      </Button>
      <Button variant="primary" data-tour="feedback.primary" {...viewOnlyProps(viewOnly)} onPress={() => compose.open('request')}>
        {FEEDBACK.actions.newRequest}
      </Button>
    </>
  );
}
