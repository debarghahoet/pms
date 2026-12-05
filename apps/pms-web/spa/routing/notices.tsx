// The bottom notice bar's three notices (11 §11.7 rule 2, D97), from the system store. One notice is one element:
// AppShell's caller keys it by kind, so a change replaces it rather than editing its text (rule 4).
// TODO(AG-09 CMP-37): Banner's bottom variant replaces this stand-in's look; the texts and the keying stay here.
import { Button, announce } from '@pms/ui';
import { useEffect, useState } from 'react';
import type { ApiClient, SystemState } from '../apiClient.ts';
import styles from './notices.module.css';
import { checkService } from './service.ts';

export type Notice = NonNullable<SystemState['notice']>;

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
} as const satisfies Record<Notice, string>;

export function NoticeBar({ kind, api }: { kind: Notice; api: ApiClient }) {
  const [pending, setPending] = useState(false);
  // The bar arrives without a person's action, so it is said once, politely (CMP-19); its element has no live role.
  useEffect(() => announce(NOTICE_TEXT[kind]), [kind]);
  return (
    <div className={styles.bar} data-notice={kind}>
      <p>{NOTICE_TEXT[kind]}</p>
      {kind === 'network' ? (
        // once, at the person's request: an answer ends the notice (09 §3.10)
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
      ) : null}
    </div>
  );
}
