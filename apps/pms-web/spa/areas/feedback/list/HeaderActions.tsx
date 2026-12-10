// The header's actions: Give feedback beside the one primary, New request, and for an admin the question settings. Below 600 px the
// header keeps its title and the one filled action: Give feedback and the settings go into a "More" menu, so the row never wraps.
// Writes are disabled (with the reason) while viewing as someone.
import { Button, Link, Menu } from '@pms/ui';
import { type ReactNode, useEffect, useState } from 'react';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useFeedbackRoles } from '../common/useFeedbackRoles.ts';
import { FEEDBACK } from '../copy.ts';

const NARROW = '(max-width: 599.98px)';

/** Whether the window is narrower than 600 px, kept current. Where the browser can't say, it is not. */
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia(NARROW).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia(NARROW);
    const sync = (): void => setNarrow(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  return narrow;
}

export function HeaderActions(): ReactNode {
  const { admin } = useFeedbackRoles();
  const viewOnly = useViewOnly();
  const compose = useSearchOverlay('new');
  const narrow = useNarrow();
  const primary = (
    <Button variant="primary" data-tour="feedback.primary" {...viewOnlyProps(viewOnly)} onPress={() => compose.open('request')}>
      {FEEDBACK.actions.newRequest}
    </Button>
  );
  if (narrow) {
    const items = [
      { id: 'give', label: FEEDBACK.actions.give, onAction: () => compose.open('feedback'), ...(viewOnly ? { disabledReason: FEEDBACK.actions.viewOnly } : {}) },
      ...(admin ? [{ id: 'settings', label: FEEDBACK.actions.settings, href: '/feedback/settings' }] : []),
    ];
    return (
      <>
        <Menu label={FEEDBACK.actions.more} items={items} />
        {primary}
      </>
    );
  }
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
      {primary}
    </>
  );
}
