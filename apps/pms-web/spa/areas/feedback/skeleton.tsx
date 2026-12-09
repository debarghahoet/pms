// The routes' pending states, all in the eager bundle: the main page's own frame with bars where its data will be, and
// for each of the other pages its header over a busy body of the boxes the loaded page has (a title row, two lines of
// text and the form's or the chart's blocks), so the page lands where it stood. Each is a named component: the router
// renders it, and a component is never called as a function.
import { Card, SkeletonBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { CardGrid, Page, SkeletonCards } from '../../shared/layout.tsx';
import { FEEDBACK } from './copy.ts';
import { FeedbackFrame } from './list/FeedbackFrame.tsx';
import { PanelSkeleton } from './list/PanelSkeleton.tsx';

export function FeedbackPending(): ReactNode {
  return <FeedbackFrame figures={null} panel={(tab) => <PanelSkeleton tab={tab} />} />;
}

export function RespondPending(): ReactNode {
  return (
    <Page title={FEEDBACK.respond.titleLoading} width="measure" busy>
      <SkeletonCards count={3} columns={2} />
    </Page>
  );
}

export function ResultsPending(): ReactNode {
  return (
    <Page title={FEEDBACK.results.titleLoading} width="wide" busy>
      <CardGrid columns={3} dense>
        <Card>
          <SkeletonBar width="60%" />
        </Card>
        <Card>
          <SkeletonBar width="50%" />
        </Card>
        <Card>
          <SkeletonBar width="40%" />
        </Card>
      </CardGrid>
      <SkeletonCards count={2} columns={2} />
    </Page>
  );
}

export function SettingsPending(): ReactNode {
  return (
    <Page title={FEEDBACK.settings.title} width="measure" busy>
      <SkeletonCards count={3} columns={2} />
    </Page>
  );
}
