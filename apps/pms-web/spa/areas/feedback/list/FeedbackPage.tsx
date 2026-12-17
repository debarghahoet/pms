// The main page: the frame over the selected tab's list, and the three overlays that open from it. Its data comes with
// the route's loader, so it renders once, with it. The drawers are lazy: their code loads the first time one is opened.
import { EmptyCard } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { DashRow } from '../../_kit/dash.tsx';
import { Page, PageError } from '../../../shared/layout.tsx';
import { FEEDBACK } from '../copy.ts';
import { FeedbackFrame } from './FeedbackFrame.tsx';
import { figuresOf } from './figures.ts';
import { Overlays } from './Overlays.tsx';
import { feedbackApi } from './route.ts';
import { TabPanel } from './TabPanel.tsx';

export function FeedbackPage(): ReactNode {
  const { data, outOfDate } = feedbackApi.useLoaderData();
  const router = useRouter();
  if (data === null) {
    return (
      <Page title={FEEDBACK.title} purpose={FEEDBACK.purpose.give}>
        <DashRow height="chart" columns="1">
          <EmptyCard kind="rows" heading={FEEDBACK.title} icon="message" message={FEEDBACK.failed} action={{ label: FEEDBACK.card.tryAgain, onPress: () => void router.invalidate() }} />
        </DashRow>
      </Page>
    );
  }
  return (
    <FeedbackFrame figures={figuresOf(data)} notice={outOfDate ? <PageError variant="warning" /> : null} panel={(tab) => <TabPanel tab={tab} overview={data} />}>
      <Overlays overview={data} />
    </FeedbackFrame>
  );
}
