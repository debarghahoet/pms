// What a refused write says, beside the button that sent it: the server's sentence, announced when it appears. Nothing
// when the write has not failed, or failed in a way the shell already shows.
import { InlineMessage } from '@pms/ui';
import type { ReactNode } from 'react';
import { writeMessage } from '../../../shared/write.ts';

export function Refusal({ error }: { error: unknown }): ReactNode {
  const message = writeMessage(error);
  return message === null ? null : (
    <InlineMessage variant="error" live>
      {message}
    </InlineMessage>
  );
}
