// Self feedback (`/self-feedback`). A stub from the foundation, which the second builder replaces.
import type { ReactNode } from 'react';
import { Page, PageEmpty } from '../../shared/layout.tsx';
import { SELF_FEEDBACK } from './copy.ts';

export function SelfFeedbackPage(): ReactNode {
  return (
    <Page title={SELF_FEEDBACK.title} purpose={SELF_FEEDBACK.purpose}>
      <PageEmpty title={SELF_FEEDBACK.empty.title} placeholder={{ kind: 'rows' }} />
    </Page>
  );
}
