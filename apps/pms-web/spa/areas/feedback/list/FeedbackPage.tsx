// The main page: the frame over the selected tab's list, and the three overlays that open from it. Its data comes with
// the route's loader, so it renders once, with it. The drawers are lazy: their code loads the first time one is opened.
import type { ReactNode } from 'react';
import { Page, PageError } from '../../../shared/layout.tsx';
import { FEEDBACK } from '../copy.ts';
import { FeedbackFrame } from './FeedbackFrame.tsx';
import { figuresOf } from './figures.ts';
import { Overlays } from './Overlays.tsx';
import { feedbackApi } from './route.ts';
import { TabPanel } from './TabPanel.tsx';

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
    <FeedbackFrame figures={figuresOf(data)} notice={outOfDate ? <PageError variant="warning" /> : null} panel={(tab) => <TabPanel tab={tab} overview={data} />}>
      <Overlays overview={data} />
    </FeedbackFrame>
  );
}
