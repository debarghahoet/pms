import { Button, InlineMessage } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';

/** A list that could not be read: the words and the button, inside the table's card, which keeps its height. It says so politely, as it arrives after the page. */
export function ListFailed({ onRetry }: { onRetry: () => void }): ReactNode {
  return (
    <InlineMessage
      variant="error"
      live
      actions={
        <Button size="sm" onPress={onRetry}>
          {PEOPLE.tryAgain}
        </Button>
      }
    >
      {PEOPLE.failed}
    </InlineMessage>
  );
}
