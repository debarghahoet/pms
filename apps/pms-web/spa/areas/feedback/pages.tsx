// The feedback area's chunk. A stub: a placeholder page on the shared layout, which the area's module replaces
// (docs/dev/workspace-ui.md).
import type { ReactNode } from 'react';
import { Page, PageEmpty } from '../../shared/layout.tsx';
import { FEEDBACK } from './copy.ts';

export function FeedbackPage(): ReactNode {
  return (
    <Page title={FEEDBACK.title}>
      <PageEmpty title={FEEDBACK.placeholder.title}>{FEEDBACK.placeholder.body}</PageEmpty>
    </Page>
  );
}
