// The reviews area's chunk. A stub: a placeholder page on the shared layout, which the area's module replaces
// (docs/dev/workspace-ui.md).
import type { ReactNode } from 'react';
import { Page, PageEmpty } from '../../shared/layout.tsx';
import { REVIEWS } from './copy.ts';

export function ReviewsPage(): ReactNode {
  return (
    <Page title={REVIEWS.title}>
      <PageEmpty title={REVIEWS.placeholder.title}>{REVIEWS.placeholder.body}</PageEmpty>
    </Page>
  );
}
