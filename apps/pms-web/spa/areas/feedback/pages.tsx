// The feedback area's one chunk: the main page (tabs over four lists, three drawers) and the response, results and
// settings pages. The main page's data comes with its route's loader, so it renders once, with it.
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page, PageError } from '../../shared/layout.tsx';
import { NewRequestDrawer, GiveDrawer } from './compose.tsx';
import { FEEDBACK } from './copy.ts';
import { RequestDrawer } from './drawer.tsx';
import { FeedbackFrame } from './frame.tsx';
import { TabPanel } from './lists.tsx';

export { RespondPage } from './respond.tsx';
export { ResultsPage } from './results.tsx';
export { SettingsPage } from './settings.tsx';

const feedbackApi = getRouteApi('/signed-in/feedback');

export function FeedbackPage(): ReactNode {
  const { data, outOfDate } = feedbackApi.useLoaderData();
  if (data === null) {
    return (
      <Page title={FEEDBACK.title}>
        <PageError>{FEEDBACK.failed}</PageError>
      </Page>
    );
  }
  return (
    <FeedbackFrame overview={data} notice={outOfDate ? <PageError variant="warning" /> : null} panel={(tab) => <TabPanel tab={tab} overview={data} />}>
      <RequestDrawer overview={data} />
      <NewRequestDrawer />
      <GiveDrawer />
    </FeedbackFrame>
  );
}
