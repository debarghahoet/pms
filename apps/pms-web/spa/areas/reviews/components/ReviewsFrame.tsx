// The page: its header with the one primary action, and the tabs a person has with the current tab's content in the panel.
// A person with one tab has no tab bar. The tour's `reviews.views` landmark is the tabs (or, with none, the content).
// Small, because the skeleton imports it.
import { Tabs } from '@pms/ui';
import type { ReactNode } from 'react';
import { Page } from '../../../shared/layout.tsx';
import { REVIEWS } from '../copy.ts';
import { reviewsHref, type ReviewsTab } from '../model.ts';
import { Stack } from './layout.tsx';

export interface ReviewsFrameProps {
  tabs: readonly ReviewsTab[];
  current: ReviewsTab;
  /** The page's one primary action. */
  actions?: ReactNode;
  busy?: boolean;
  children?: ReactNode;
}

export function ReviewsFrame({ tabs, current, actions, busy = false, children }: ReviewsFrameProps): ReactNode {
  return (
    <Page title={REVIEWS.title} purpose={REVIEWS.purpose[current]} actions={actions} busy={busy}>
      <div>
        {tabs.length > 1 ? (
          <Tabs tour="reviews.views" aria-label={REVIEWS.tabs.label} selectedKey={current} tabs={tabs.map((tab) => ({ id: tab, label: REVIEWS.tabs[tab], href: reviewsHref({}, { tab }) }))}>
            <Stack gap="section">{children}</Stack>
          </Tabs>
        ) : (
          <Stack gap="section">{children}</Stack>
        )}
      </div>
    </Page>
  );
}
