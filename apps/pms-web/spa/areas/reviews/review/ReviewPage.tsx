// One review, on its own page: who and when at the top, the self review, the manager's assessment and the final result in the
// order they happen, and the period's figures beside them. The page shows the written parts as read-only text. The person writes
// their self review, and the recorded manager the assessment, in a drawer a button in that section opens, and the person
// acknowledges their result here; for anyone else, and for an admin viewing as someone, it is read-only.
import { InlineMessage } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { istToday } from '../../../format.ts';
import { Page, PageError } from '../../../shared/layout.tsx';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { StageChip } from '../components/chips.tsx';
import { Stack } from '../components/layout.tsx';
import { REVIEWS } from '../copy.ts';
import { reviewsHref } from '../model.ts';
import { AcknowledgeCard } from './forms/AcknowledgeCard.tsx';
import { ContextAside } from './context/ContextAside.tsx';
import { ManagerSection, ResultSection, SelfSection } from './ReviewSections.tsx';
import { ReviewSummary } from './ReviewSummary.tsx';
import styles from './review.module.css';

const reviewApi = getRouteApi('/signed-in/reviews/$id');
const R = REVIEWS.review;

export function ReviewPage(): ReactNode {
  const { data, outOfDate } = reviewApi.useLoaderData();
  const viewOnly = useViewOnly();
  const today = istToday();

  if (data === null) {
    return (
      <Page title={R.title} purpose={R.purpose}>
        <PageError>{R.failed}</PageError>
      </Page>
    );
  }

  const { cycle, subject, viewer, can } = data;
  const adminOnly = viewer.admin && !viewer.manager;
  const back = viewer.self
    ? { href: '/reviews', label: R.back }
    : { href: reviewsHref({}, { tab: adminOnly ? 'calibration' : 'team', cycle: cycle.id }), label: adminOnly ? REVIEWS.tabs.calibration : R.backTeam };
  const privileged = viewer.manager || viewer.admin;
  const finalVisible = data.finalGrade !== null && (privileged || data.publishedAt !== null);

  return (
    <Page
      title={viewer.self ? R.own(cycle.name) : R.of(subject.displayName, cycle.name)}
      purpose={R.purpose}
      documentTitle={R.title}
      back={back}
      status={<StageChip state={cycle.state} />}
      meta={cycle.state === 'published' && viewer.self ? undefined : REVIEWS.stageNote[cycle.state]}
    >
      {outOfDate ? <PageError variant="warning" /> : null}
      {viewOnly && (can.writeSelf || can.writeManager || can.acknowledge) ? <InlineMessage variant="info">{R.viewOnly}</InlineMessage> : null}
      {/* full width above the two columns: beside the period's figures its six facts would be cut short */}
      <ReviewSummary detail={data} today={today} />
      <div className={styles.layout}>
        <Stack gap="section">
          <SelfSection detail={data} viewOnly={viewOnly} />
          {privileged || (viewer.self && data.assessment !== null) ? <ManagerSection detail={data} viewOnly={viewOnly} /> : null}
          {finalVisible || can.calibrate ? <ResultSection detail={data} /> : null}
          {can.acknowledge ? <AcknowledgeCard detail={data} /> : null}
        </Stack>
        <Stack as="aside" aria-label={R.context.heading} gap="section">
          <ContextAside detail={data} today={today} />
        </Stack>
      </div>
    </Page>
  );
}
