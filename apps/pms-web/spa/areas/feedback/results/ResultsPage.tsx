// The results page. For the subject's manager chain and admins it is every response by name, with the figures; for the
// subject it is the released summary: an average and a count by relationship group, and comments without names, with
// small groups withheld on an anonymous request (said in words). A figure is a bar and a number; colour is never alone.
import { WS_FEEDBACK_MIN_GROUP, type WsFeedbackResults } from '@pms/contracts/api';
import { Button, InlineMessage, toast } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page, PageError } from '../../../shared/layout.tsx';
import { Dash } from '../../_kit/dash.tsx';
import { RequestStateChip } from '../common/StateChips.tsx';
import { FEEDBACK } from '../copy.ts';
import { CommentsSection } from './CommentsSection.tsx';
import { buildCsv, downloadCsv } from './csv.ts';
import { RatingsSection } from './RatingsSection.tsx';
import { ResponsesSection } from './ResponsesSection.tsx';
import { ResultTiles } from './ResultTiles.tsx';

const resultsApi = getRouteApi('/signed-in/feedback/results/$id');

function titleOf(data: WsFeedbackResults, full: boolean): string {
  if (data.kind !== 'given') return FEEDBACK.results.title(data.subject.displayName);
  return full ? FEEDBACK.results.givenTitleFor(data.subject.displayName) : FEEDBACK.results.givenTitle;
}

export function ResultsPage(): ReactNode {
  const { data, outOfDate } = resultsApi.useLoaderData();
  const back = { href: '/feedback', label: FEEDBACK.results.back };
  if (data === null) {
    return (
      <Page title={FEEDBACK.results.titleLoading} purpose={FEEDBACK.results.purpose} back={back}>
        <PageError>{FEEDBACK.results.failed}</PageError>
      </Page>
    );
  }
  const full = data.view === 'full';
  const hasRatings = data.ratings.length > 0;

  const download = (): void => {
    downloadCsv(buildCsv(data));
    toast.success(FEEDBACK.results.downloaded);
  };

  return (
    <Page
      title={titleOf(data, full)}
      purpose={FEEDBACK.results.purpose}
      back={back}
      status={<RequestStateChip state={data.state} />}
      meta={full ? FEEDBACK.results.fullNote : FEEDBACK.results.summaryNote}
      actions={full ? <Button onPress={download}>{FEEDBACK.results.download}</Button> : null}
    >
      {outOfDate ? <PageError variant="warning" /> : null}
      <Dash>
        {data.withheldGroups.length > 0 ? (
          <InlineMessage variant="warning">{FEEDBACK.results.withheld(data.withheldGroups.map((group) => FEEDBACK.relationshipGroup[group]).join(', '), WS_FEEDBACK_MIN_GROUP)}</InlineMessage>
        ) : null}
        {!full && data.anonymity === 'anonymous' && data.withheldGroups.length === 0 ? <InlineMessage variant="info">{FEEDBACK.results.anonymousNote}</InlineMessage> : null}
        {hasRatings ? <RatingsSection data={data} /> : null}
        {full ? <ResponsesSection data={data} /> : <CommentsSection data={data} />}
        {hasRatings ? <ResultTiles data={data} full={full} /> : null}
      </Dash>
    </Page>
  );
}
