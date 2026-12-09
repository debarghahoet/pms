// The response page: which of its states it is in (not a reviewer, closed, view only, or a form to fill in), and the
// page header they share. Under view-as it is not a form at all: what the viewed person wrote is never shown.
import { Button, InlineMessage } from '@pms/ui';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page, PageEmpty, PageError } from '../../../shared/layout.tsx';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { AnswerList } from '../common/AnswerList.tsx';
import { dueText } from '../common/dates.ts';
import { RequestStateChip } from '../common/StateChips.tsx';
import text from '../common/text.module.css';
import { FEEDBACK } from '../copy.ts';
import { ResponseForm } from './ResponseForm.tsx';

const respondApi = getRouteApi('/signed-in/feedback/respond/$id');

export function RespondPage(): ReactNode {
  const { data, outOfDate } = respondApi.useLoaderData();
  const viewOnly = useViewOnly();
  const navigate = useNavigate();
  const toList = () => void navigate({ to: '/feedback' });
  const back = { href: '/feedback?tab=give', label: FEEDBACK.respond.back };

  if (data === null) {
    return (
      <Page title={FEEDBACK.respond.titleLoading} width="measure" back={back}>
        <PageError>{FEEDBACK.respond.failed}</PageError>
      </Page>
    );
  }
  const header = {
    title: FEEDBACK.respond.title(data.subject.displayName),
    back,
    status: <RequestStateChip state={data.state} />,
    meta: data.kind === 'request' ? FEEDBACK.respond.dueOn(dueText(data.dueOn)) : undefined,
  };

  if (data.mine === null) {
    return (
      <Page width="measure" {...header}>
        <PageEmpty
          title={FEEDBACK.respond.notReviewer.title}
          action={
            <Button variant="primary" onPress={toList}>
              {FEEDBACK.respond.notReviewer.action}
            </Button>
          }
        >
          {FEEDBACK.respond.notReviewer.body}
        </PageEmpty>
      </Page>
    );
  }
  const writing = !viewOnly && !data.mine.withheld && data.state === 'open';
  // writing has the outline beside it, so its page is the wide one; reading is at the measure
  return (
    <Page width={writing ? 'wide' : 'measure'} {...header}>
      {outOfDate ? <PageError variant="warning" /> : null}
      {viewOnly || data.mine.withheld ? (
        <InlineMessage variant="info">{FEEDBACK.respond.viewOnly}</InlineMessage>
      ) : data.state !== 'open' ? (
        <>
          <PageEmpty
            title={FEEDBACK.respond.closed.title}
            action={
              <Button variant="primary" onPress={toList}>
                {FEEDBACK.respond.closed.action}
              </Button>
            }
          >
            {FEEDBACK.respond.closed.body}
          </PageEmpty>
          {data.mine.answers.length === 0 ? <p className={text.muted}>{FEEDBACK.respond.noAnswers}</p> : <AnswerList questions={data.questions} answers={data.mine.answers} />}
        </>
      ) : (
        <ResponseForm detail={data} mine={data.mine} />
      )}
    </Page>
  );
}
