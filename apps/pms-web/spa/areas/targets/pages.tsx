// The targets area's chunk. A stub: a placeholder page on the shared layout, which the area's module replaces
// (docs/dev/workspace-ui.md).
import type { ReactNode } from 'react';
import { Page, PageEmpty } from '../../shared/layout.tsx';
import { TARGETS } from './copy.ts';

export function TargetsPage(): ReactNode {
  return (
    <Page title={TARGETS.title}>
      <PageEmpty title={TARGETS.placeholder.title}>{TARGETS.placeholder.body}</PageEmpty>
    </Page>
  );
}
