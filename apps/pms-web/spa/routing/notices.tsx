// The bottom notice bar's three notices (11 §11.7 rule 2, D97), from the system store. AppShell renders the NoticeBar
// once, which shows the most urgent notice and announces it (CMP-37); this file gives it the notice with 09's words.
import { Button, Notice } from '@pms/ui';
import { type ReactElement, type ReactNode, useState } from 'react';
import type { ApiClient, SystemState } from '../apiClient.ts';
import { checkService } from './service.ts';

export type NoticeKind = NonNullable<SystemState['notice']>;

/**
 * 09 §3.8 and §9.5, less the sentences only an editor can say (the last-saved time, "Your text is still here",
 * "Copy text"), which FormShell adds where it has them.
 */
export const NOTICE_TEXT = {
  paused:
    'The PMS is paused until 05:30 IST because it reached its daily usage limit. Deadlines that fall in the pause will be extended.',
  'read-only':
    'The PMS is read-only for maintenance. You can read everything you normally can; changes are paused. Your drafts are safe.',
  network: "We can't reach the PMS right now.",
} as const satisfies Record<NoticeKind, string>;

/** The network notice's action: once, at the person's request. An answer ends the notice (09 §3.10). */
function TryAgain({ api }: { api: ApiClient }): ReactNode {
  const [pending, setPending] = useState(false);
  return (
    <Button
      isPending={pending}
      pendingLabel="Trying again…"
      onPress={() => {
        setPending(true);
        void checkService(api).finally(() => setPending(false));
      }}
    >
      Try again
    </Button>
  );
}

/**
 * The notice for the store's condition, or none. An element, not a component of this file's own, because NoticeBar
 * reads its children's kinds before they render.
 */
export function systemNotice(kind: NoticeKind | null, api: ApiClient): ReactElement | null {
  if (kind === null) return null;
  return (
    <Notice kind={kind} action={kind === 'network' ? <TryAgain api={api} /> : undefined}>
      {NOTICE_TEXT[kind]}
    </Notice>
  );
}
