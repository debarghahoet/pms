// One review, on its own page (long writing gets a page, not an overlay): who and when at the top, the self review, the
// manager's assessment and the final result in the order they happen, and the period's figures beside them. The person
// writes their self review here, the recorded manager the assessment, and the person acknowledges their result; for
// anyone else, and for an admin viewing as someone, it is read-only.
import { Card, InlineMessage, Link, SummaryList } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { formatDate, istToday } from '../../format.ts';
import { Page, PageError, Section } from '../../shared/layout.tsx';
import { useViewOnly } from '../../shared/viewAs/index.ts';
import { REVIEWS } from './copy.ts';
import { reviewsHref } from './model.ts';
import { GradeChip, StageChip } from './parts.tsx';
import { AcknowledgeCard, ManagerForm, SelfForm } from './reviewForms.tsx';
import { ContextAside, ManagerView, ResultView, SelfView } from './reviewParts.tsx';
import styles from './reviews.module.css';

const reviewApi = getRouteApi('/signed-in/reviews/$id');
const R = REVIEWS.review;

export function ReviewPage(): ReactNode {
  const { data, outOfDate } = reviewApi.useLoaderData();
  const viewOnly = useViewOnly();
  const today = istToday();

  if (data === null) {
    return (
      <Page title={R.title}>
        <PageError>{R.failed}</PageError>
      </Page>
    );
  }

  const { cycle, subject, manager, viewer, can } = data;
  const title = viewer.self ? R.own(cycle.name) : R.of(subject.displayName, cycle.name);
  const back = viewer.self ? { href: '/reviews', label: R.back } : { href: reviewsHref({}, { tab: viewer.admin && !viewer.manager ? 'calibration' : 'team', cycle: cycle.id }), label: viewer.admin && !viewer.manager ? REVIEWS.tabs.calibration : R.backTeam };
  const privileged = viewer.manager || viewer.admin;
  const finalVisible = data.finalGrade !== null && (privileged || data.publishedAt !== null);
  const selfOpen = can.writeSelf && !viewOnly;
  const managerOpen = can.writeManager && !viewOnly;
  const showManager = privileged || (viewer.self && data.assessment !== null);

  return (
    <Page title={title} documentTitle={R.title} back={back} status={<StageChip state={cycle.state} />} meta={cycle.state === 'published' && viewer.self ? undefined : REVIEWS.stageNote[cycle.state]}>
      {outOfDate ? <PageError variant="warning" /> : null}
      {viewOnly && (can.writeSelf || can.writeManager || can.acknowledge) ? <InlineMessage variant="info">{R.viewOnly}</InlineMessage> : null}
      <div className={styles.layout}>
        <div className={styles.panel}>
          <Card headingLevel={2} heading={R.summary.heading}>
            <SummaryList
              items={[
                { term: R.summary.person, value: `${subject.displayName}${subject.designation ? ` · ${subject.designation}` : ''}` },
                { term: R.summary.manager, value: manager?.displayName ?? R.summary.noManager },
                { term: R.summary.period, value: REVIEWS.period(formatDate(cycle.periodFrom, { today }), formatDate(cycle.periodTo, { today })) },
                { term: R.summary.selfDue, value: data.selfDueOn === null ? REVIEWS.noDue : formatDate(data.selfDueOn, { today }) },
                { term: R.summary.managerDue, value: data.managerDueOn === null ? REVIEWS.noDue : formatDate(data.managerDueOn, { today }) },
                ...(finalVisible ? [{ term: R.summary.grade, value: <GradeChip label={cycle.gradeScale.find((g) => g.key === data.finalGrade)?.label ?? data.finalGrade} /> }] : []),
              ]}
            />
          </Card>

          <Section title={R.self.heading} note={selfOpen ? R.self.note : undefined}>
            {selfOpen ? (
              <SelfForm detail={data} />
            ) : (
              <div className={styles.stack}>
                {viewer.self && cycle.state !== 'self_review' && data.self === null ? <InlineMessage variant="info">{R.notOpen.self}</InlineMessage> : null}
                <SelfView detail={data} />
              </div>
            )}
          </Section>

          {showManager ? (
            <Section title={viewer.self ? R.manager.yourManager : R.manager.heading} note={managerOpen ? R.manager.note : undefined}>
              {managerOpen ? (
                <ManagerForm detail={data} />
              ) : (
                <div className={styles.stack}>
                  {viewer.recordedManager && cycle.state !== 'manager_review' && data.assessment === null && !viewOnly ? <InlineMessage variant="info">{R.notOpen.manager}</InlineMessage> : null}
                  <ManagerView detail={data} />
                </div>
              )}
            </Section>
          ) : null}

          {finalVisible || can.calibrate ? (
            <Section title={R.result.heading}>
              <div className={styles.stack}>
                <ResultView detail={data} />
                {can.calibrate ? (
                  <Link variant="standalone" href={reviewsHref({}, { tab: 'calibration', cycle: cycle.id, person: data.id })} goTo>
                    {R.result.setIt}
                  </Link>
                ) : null}
              </div>
            </Section>
          ) : null}

          {can.acknowledge ? <AcknowledgeCard detail={data} /> : null}
        </div>
        <aside className={styles.panel} aria-label={R.context.heading}>
          <ContextAside detail={data} />
        </aside>
      </div>
    </Page>
  );
}
