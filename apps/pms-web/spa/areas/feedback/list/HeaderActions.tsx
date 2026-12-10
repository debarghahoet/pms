// The header's actions, the same at every width: one filled action, New request, and one quiet "More actions" menu holding Give
// feedback and, for an admin, the question settings (ui-standards 3.1: a page header holds one action). Writes are disabled (with
// the reason) while viewing as someone.
import { Button, Menu } from '@pms/ui';
import type { ReactNode } from 'react';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useFeedbackRoles } from '../common/useFeedbackRoles.ts';
import { FEEDBACK } from '../copy.ts';

export function HeaderActions(): ReactNode {
  const { admin } = useFeedbackRoles();
  const viewOnly = useViewOnly();
  const compose = useSearchOverlay('new');
  const items = [
    { id: 'give', label: FEEDBACK.actions.give, onAction: () => window.setTimeout(() => compose.open('feedback'), 0), // after the menu has given focus back to its button, so the drawer returns it there on close
       ...(viewOnly ? { disabledReason: FEEDBACK.actions.viewOnly } : {}) },
    ...(admin ? [{ id: 'settings', label: FEEDBACK.actions.settings, href: '/feedback/settings' }] : []),
  ];
  return (
    <>
      <Menu kind="more" align="end" label={FEEDBACK.actions.more} items={items} />
      <Button variant="primary" data-tour="feedback.primary" {...viewOnlyProps(viewOnly)} onPress={() => compose.open('request')}>
        {FEEDBACK.actions.newRequest}
      </Button>
    </>
  );
}
