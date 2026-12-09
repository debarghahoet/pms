import { Button, InlineMessage } from '@pms/ui';
import type { ReactNode } from 'react';
import { TARGETS } from '../copy.ts';

/** What the drawer says when its own read failed: the target is gone or not the person's to see, or the read can be tried again. */
export function ReadMessage({ missing, onRetry }: { missing: boolean; onRetry: () => void }): ReactNode {
  if (missing) return <InlineMessage variant="info">{TARGETS.details.missing}</InlineMessage>;
  return (
    <InlineMessage
      variant="error"
      actions={
        <Button size="sm" onPress={onRetry}>
          {TARGETS.tryAgain}
        </Button>
      }
    >
      {TARGETS.details.failed}
    </InlineMessage>
  );
}
