// What the request drawer shows for the state of its read: the words of a request that is not there, a message with
// "Try again" when the read failed, the loading rows, or the request.
import type { WsFeedbackDetail } from '@pms/contracts/api';
import { Button, InlineMessage } from '@pms/ui';
import type { ReactNode } from 'react';
import { FEEDBACK } from '../copy.ts';
import { DetailBody, DetailSkeleton } from './DetailBody.tsx';

export interface DrawerContentProps {
  /** The request once it has been read. */
  detail: WsFeedbackDetail | undefined;
  /** Why it could not be read, if it could not: not there (or not the person's to see), or a failed read. */
  failure: 'missing' | 'failed' | null;
  onRetry: () => void;
}

export function DrawerContent({ detail, failure, onRetry }: DrawerContentProps): ReactNode {
  if (failure === 'missing') return <InlineMessage variant="info">{FEEDBACK.drawer.missing}</InlineMessage>;
  if (failure === 'failed') {
    return (
      <InlineMessage variant="error" actions={<Button size="sm" onPress={onRetry}>{FEEDBACK.drawer.tryAgain}</Button>}>
        {FEEDBACK.drawer.failed}
      </InlineMessage>
    );
  }
  return detail === undefined ? <DetailSkeleton /> : <DetailBody detail={detail} />;
}
