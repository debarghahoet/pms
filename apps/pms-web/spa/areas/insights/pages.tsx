// The insights area's chunk. A stub: a placeholder page on the shared layout, which the area's module replaces
// (docs/dev/workspace-ui.md).
import type { ReactNode } from 'react';
import { Page, PageEmpty } from '../../shared/layout.tsx';
import { INSIGHTS } from './copy.ts';

export function InsightsPage(): ReactNode {
  return (
    <Page title={INSIGHTS.title}>
      <PageEmpty title={INSIGHTS.placeholder.title}>{INSIGHTS.placeholder.body}</PageEmpty>
    </Page>
  );
}
