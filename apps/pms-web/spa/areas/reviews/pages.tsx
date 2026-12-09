// Reviews' chunk: the tabs page (my reviews, my team's, and for admins the cycles, calibration and the grade scale) and one
// review's own page. The data comes with each route's loader; only the drawers and the forms read for themselves.
import { PageError } from '../../shared/layout.tsx';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useWorkspace } from '../../shared/workspace.ts';
import { CalibrationTab } from './calibration.tsx';
import { REVIEWS } from './copy.ts';
import { CyclesTab } from './cycles.tsx';
import { GradesTab } from './grades.tsx';
import { tabsFor } from './model.ts';
import { MineTab } from './mine.tsx';
import { ReviewsFrame } from './parts.tsx';
import { TeamTab } from './team.tsx';

export { ReviewPage } from './review.tsx';

const reviewsApi = getRouteApi('/signed-in/reviews');

export function ReviewsPage(): ReactNode {
  const loaded = reviewsApi.useLoaderData();
  const search = reviewsApi.useSearch();
  const { session } = useWorkspace();
  const tabs = tabsFor(session.capabilities);
  const admin = session.capabilities.includes('workspace.admin');

  if (loaded.data === null) {
    return (
      <ReviewsFrame tabs={tabs} current={loaded.tab}>
        <PageError>{REVIEWS.failed}</PageError>
      </ReviewsFrame>
    );
  }

  switch (loaded.tab) {
    case 'team':
      return <TeamTab data={loaded.data} outOfDate={loaded.outOfDate} tabs={tabs} search={search} />;
    case 'cycles':
      return <CyclesTab data={loaded.data} outOfDate={loaded.outOfDate} tabs={tabs} search={search} />;
    case 'calibration':
      return <CalibrationTab data={loaded.data} outOfDate={loaded.outOfDate} tabs={tabs} search={search} />;
    case 'grades':
      return <GradesTab data={loaded.data} outOfDate={loaded.outOfDate} tabs={tabs} />;
    default:
      return <MineTab data={loaded.data} outOfDate={loaded.outOfDate} tabs={tabs} admin={admin} team={loaded.tab === 'mine' ? loaded.team : undefined} />;
  }
}
