// "Run reminders now" (API-411; P12; admins, and never in production: the callers draw it inside `import.meta.env.MODE !== 'production'`, so the
// production build folds it away). Locally nothing fires the 15-minute timer, so this is how an admin makes the day's reminders. A secondary action in
// one line: the button, and beside it one line of what the run did ("2 reminders made, 6 cleared, 1 email handled"). The line's box is always there
// (a muted placeholder dash before a run), so a run moves nothing. Every pilot read is read again after it, so the list and the dot follow.
import { Button } from '@pms/ui';
import type { ReactNode } from 'react';
import type { WriteEnv } from '../../../shared/writeWith.ts';
import { NOTIFICATIONS as COPY } from '../copy.ts';
import { useRunReminders } from '../mutations.ts';
import styles from '../notifications.module.css';

export function RunReminders({ env }: { env: WriteEnv }): ReactNode {
  const run = useRunReminders(env);
  const line = run.isError ? COPY.run.failed : run.data === undefined ? null : COPY.run.result(run.data.made, run.data.settled, run.data.emailed);
  return (
    <div className={styles.run} data-component="run-reminders">
      <Button variant="quiet" size="sm" isPending={run.isPending} pendingLabel={COPY.run.running} onPress={() => run.mutate()}>
        {COPY.run.button}
      </Button>
      <p className={styles.runLine} role="status" data-failed={run.isError ? 'true' : undefined}>
        {line}
      </p>
    </div>
  );
}
