// The people area's chunk. A stub: a placeholder page on the shared layout, which the area's module replaces
// (docs/dev/workspace-ui.md).
import type { ReactNode } from 'react';
import { Page, PageEmpty } from '../../shared/layout.tsx';
import { PEOPLE } from './copy.ts';

export function PeoplePage(): ReactNode {
  return (
    <Page title={PEOPLE.title}>
      <PageEmpty title={PEOPLE.placeholder.title}>{PEOPLE.placeholder.body}</PageEmpty>
    </Page>
  );
}
