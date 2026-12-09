// Reviews' tabs page: My reviews, and for managers and admins the team's reviews, the cycles, calibration and the grade
// scale. One review's own page is `./review/ReviewPage.tsx`, a chunk of its own. The data comes with the route's loader; each
// tab reads it from the route (./useReviewsTab.ts) and the other tabs' code loads on its own (./tabs.ts).
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { PageError } from '../../shared/layout.tsx';
import { useWorkspace } from '../../shared/workspace.ts';
import { ReviewsFrame } from './components/ReviewsFrame.tsx';
import { REVIEWS } from './copy.ts';
import { tabsFor } from './model.ts';
import { MineTab } from './mine/MineTab.tsx';
import { TAB_PAGES } from './tabs.ts';

const reviewsApi = getRouteApi('/signed-in/reviews');

export function ReviewsPage(): ReactNode {
  const loaded = reviewsApi.useLoaderData();
  const { session } = useWorkspace();

  if (loaded.data === null) {
    return (
      <ReviewsFrame tabs={tabsFor(session.capabilities)} current={loaded.tab}>
        <PageError>{REVIEWS.failed}</PageError>
      </ReviewsFrame>
    );
  }
  if (loaded.tab === 'mine') return <MineTab />;
  const Tab = TAB_PAGES[loaded.tab];
  return <Tab />;
}
