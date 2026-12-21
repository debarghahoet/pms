// The toolbar under the page header: Unread or All, the kit's segmented control for views, kept in the address so a view can be shared and Back returns to it.
import { SegmentedControl, Toolbar } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { NOTIFICATIONS as COPY } from '../copy.ts';
import { type NotificationsShow, notificationsHref } from '../model.ts';

const OPTIONS = [
  { id: 'unread', label: COPY.switch.unread },
  { id: 'all', label: COPY.switch.all },
] as const;

export function Views({ show }: { show: NotificationsShow }): ReactNode {
  const router = useRouter();
  return (
    <Toolbar
      aria-label={COPY.switch.label}
      start={<SegmentedControl aria-label={COPY.switch.label} options={OPTIONS} value={show} onChange={(id) => void router.navigate({ href: notificationsHref(id === 'all' ? 'all' : 'unread'), replace: true })} />}
    />
  );
}
