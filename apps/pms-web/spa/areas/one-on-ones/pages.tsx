// The one-on-ones area's chunk. A stub: a placeholder page on the shared layout, which the area's module replaces
// (docs/dev/workspace-ui.md).
import type { ReactNode } from 'react';
import { Page, PageEmpty } from '../../shared/layout.tsx';
import { ONE_ON_ONES } from './copy.ts';

export function OneOnOnesPage(): ReactNode {
  return (
    <Page title={ONE_ON_ONES.title}>
      <PageEmpty title={ONE_ON_ONES.placeholder.title}>{ONE_ON_ONES.placeholder.body}</PageEmpty>
    </Page>
  );
}
