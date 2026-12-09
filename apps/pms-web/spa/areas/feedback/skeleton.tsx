// The feedback page while its overview loads: the route's `pendingComponent`, shown once the load has taken 300 ms. It is
// the page's own frame (header, figures, tabs) with bars where the data will be, and the selected tab's table in its
// own columns, so the loaded page lands where it stood.
import type { ReactNode } from 'react';
import { FeedbackFrame, PanelSkeleton } from './frame.tsx';

export function FeedbackPending(): ReactNode {
  return <FeedbackFrame overview={null} panel={(tab) => <PanelSkeleton tab={tab} />} />;
}
