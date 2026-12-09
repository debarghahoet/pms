import { Button, InlineMessage } from '@pms/ui';
import type { ReactNode } from 'react';
import { PEOPLE } from '../copy.ts';
import { ListState } from './frames.tsx';

/** A list that could not be read: the words and the button, in a box as tall as the list's skeleton. It says so politely, as it arrives after the page. */
export function ListFailed({ onRetry }: { onRetry: () => void }): ReactNode {
  return (
    <ListState>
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
    </ListState>
  );
}
