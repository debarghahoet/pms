// The goals area's chunk. A stub: a placeholder page on the shared layout, which the area's module replaces
// (docs/dev/workspace-ui.md).
import type { ReactNode } from 'react';
import { Page, PageEmpty } from '../../shared/layout.tsx';
import { GOALS } from './copy.ts';

export function GoalsPage(): ReactNode {
  return (
    <Page title={GOALS.title}>
      <PageEmpty title={GOALS.placeholder.title}>{GOALS.placeholder.body}</PageEmpty>
    </Page>
  );
}
