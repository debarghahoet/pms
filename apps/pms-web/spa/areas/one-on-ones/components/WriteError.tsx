import { InlineMessage } from '@pms/ui';
import type { ReactNode } from 'react';

/** What a refused write says, beside the form or list it came from and read out politely. Nothing while there is nothing to say. */
export function WriteError({ message }: { message: string | null }): ReactNode {
  return message ? (
    <InlineMessage variant="error" live>
      {message}
    </InlineMessage>
  ) : null;
}
