// Self feedback while it loads: the route's `pendingComponent` (11 §11.4 rule 4). A stub from the foundation.
import type { ReactNode } from 'react';
import { Page } from '../../shared/layout.tsx';
import { SELF_FEEDBACK } from './copy.ts';

export function SelfFeedbackPending(): ReactNode {
  return <Page title={SELF_FEEDBACK.title} purpose={SELF_FEEDBACK.purpose} busy />;
}
