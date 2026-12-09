// The bottom notice bar's three notices (11 §11.7 rule 2, D97), from the system store. AppShell renders the NoticeBar
// once, which shows the most urgent notice and announces it (CMP-37); this file gives it the notice with 09's words
// (./copy.ts).
import { Notice } from '@pms/ui';
import type { ReactElement } from 'react';
import type { ApiClient, SystemState } from '../apiClient.ts';
import { NOTICE_TEXT } from './copy.ts';
import { TryAgain } from './outcomes.tsx';
import { checkService } from './service.ts';

export type NoticeKind = NonNullable<SystemState['notice']>;

/**
 * The notice for the store's condition, or none. An element, not a component of this file's own, because NoticeBar
 * reads its children's kinds before they render. The network notice's action asks whether the PMS answers, once, at
 * the person's request: an answer ends the notice (09 §3.10).
 */
export function systemNotice(kind: NoticeKind | null, api: ApiClient): ReactElement | null {
  if (kind === null) return null;
  return (
    <Notice kind={kind} action={kind === 'network' ? <TryAgain run={() => checkService(api)} /> : undefined}>
      {NOTICE_TEXT[kind]}
    </Notice>
  );
}
