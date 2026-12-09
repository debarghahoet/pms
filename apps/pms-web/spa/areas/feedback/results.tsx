// The results page. For the subject's manager chain and admins it is every response by name, with the figures; for the
// subject it is the released summary: an average and a count by relationship group, and comments without names, with
// small groups withheld on an anonymous request (said in words). A figure is a bar and a number; colour is never alone.
import type { WsFeedbackResults } from '@pms/contracts/api';
import { BarChart, type BarDatum, Button, Card, Delta, InlineMessage, PlainText, StatTile, StatusChip, toast } from '@pms/ui';
import { getRouteApi } from '@tanstack/react-router';
import { type CSSProperties, type ReactNode } from 'react';
import { WS_FEEDBACK_MIN_GROUP } from '@pms/contracts/api';
import { formatDateTime } from '../../format.ts';
import { CardGrid, Page, PageEmpty, PageError, Section } from '../../shared/layout.tsx';
import { FEEDBACK } from './copy.ts';
import { buildCsv, downloadCsv } from './csv.ts';
import styles from './feedback.module.css';
import { RequestStateChip } from './parts.tsx';

const resultsApi = getRouteApi('/signed-in/feedback/results/$id');
const ONE_DECIMAL = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const stagger = (index: number): CSSProperties => ({ '--index': Math.min(index, 5) }) as CSSProperties;

/** The average over every rating question, weighted by how many ratings each has; null when nothing was rated. */
function overallOf(results: WsFeedbackResults): { average: number; count: number } | null {
  let sum = 0;
  let count = 0;
  for (const rating of results.ratings) {
    if (rating.overall.average === null) continue;
    sum += rating.overall.average * rating.overall.count;
    count += rating.overall.count;
  }
  return count === 0 ? null : { average: sum / count / 1000, count };
}

/** The subject's own average over the questions they rated themselves on, to set the others' average against. */
function selfOf(results: WsFeedbackResults): number | null {
  const values = results.ratings.flatMap((rating) => rating.groups.filter((group) => group.relationship === 'self' && group.average !== null && !group.withheld).map((group) => group.average ?? 0));
  return values.length === 0 ? null : values.reduce((total, value) => total + value, 0) / values.length / 1000;
}

export function ResultsPage(): ReactNode {
  const { data, outOfDate } = resultsApi.useLoaderData();
  const back = { href: '/feedback', label: FEEDBACK.results.back };
  if (data === null) {
    return (
      <Page title={FEEDBACK.results.titleLoading} back={back}>
        <PageError>{FEEDBACK.results.failed}</PageError>
      </Page>
    );
  }
  const full = data.view === 'full';
  const overall = overallOf(data);
  const self = selfOf(data);
  const submitted = data.responses.filter((response) => response.state === 'submitted').length;
  const declined = data.responses.filter((response) => response.state === 'declined').length;
  const shownGroups = new Set(data.ratings.flatMap((rating) => rating.groups.filter((group) => !group.withheld).map((group) => group.relationship)));
  const totalGroups = shownGroups.size + data.withheldGroups.length;

  const download = (): void => {
    downloadCsv(buildCsv(data));
    toast.success(FEEDBACK.results.downloaded);
  };

  return (
    <Page
      title={data.kind === 'given' ? (full ? FEEDBACK.results.givenTitleFor(data.subject.displayName) : FEEDBACK.results.givenTitle) : FEEDBACK.results.title(data.subject.displayName)}
      back={back}
      status={<RequestStateChip state={data.state} />}
      meta={full ? FEEDBACK.results.fullNote : FEEDBACK.results.summaryNote}
      actions={
        full ? (
          <Button onPress={download}>
            {FEEDBACK.results.download}
          </Button>
        ) : null
      }
    >
      {outOfDate ? <PageError variant="warning" /> : null}
      {data.ratings.length > 0 ? (
        <CardGrid columns={3} dense>
          <StatTile
            label={FEEDBACK.results.tiles.overall}
            value={overall === null ? FEEDBACK.results.tiles.overallNone : overall.average}
            countUp={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
            {...(overall === null ? {} : { unit: FEEDBACK.results.tiles.overallUnit })}
            helper={
              overall !== null && self !== null ? (
                <Delta value={overall.average - self} goodDirection="none" period={full ? FEEDBACK.results.tiles.overallVsSelfFull : FEEDBACK.results.tiles.overallVsSelf} format={{ maximumFractionDigits: 1 }} />
              ) : (
                FEEDBACK.results.tiles.overallNone
              )
            }
          />
          {full ? (
            <StatTile
              label={FEEDBACK.results.tiles.responses}
              value={submitted}
              countUp
              unit={FEEDBACK.results.tiles.responsesOf(data.responses.length)}
              helper={FEEDBACK.results.tiles.responsesHelp(declined)}
            />
          ) : null}
          <StatTile
            label={FEEDBACK.results.tiles.groups}
            value={shownGroups.size}
            countUp
            unit={FEEDBACK.results.tiles.groupsOf(totalGroups)}
            helper={FEEDBACK.results.tiles.groupsHelp}
          />
        </CardGrid>
      ) : null}

      {data.withheldGroups.length > 0 ? (
        <InlineMessage variant="warning">{FEEDBACK.results.withheld(data.withheldGroups.map((group) => FEEDBACK.relationshipGroup[group]).join(', '), WS_FEEDBACK_MIN_GROUP)}</InlineMessage>
      ) : null}
      {!full && data.anonymity === 'anonymous' && data.withheldGroups.length === 0 ? <InlineMessage variant="info">{FEEDBACK.results.anonymousNote}</InlineMessage> : null}

      {data.ratings.length > 0 ? (
        <Section title={FEEDBACK.results.ratings.title} note={FEEDBACK.results.ratings.note}>
          <CardGrid columns={2} as="list">
            {data.ratings.map((rating, index) => {
              const question = data.questions.find((entry) => entry.id === rating.questionId);
              const label = question?.text ?? rating.questionId;
              const bars: BarDatum[] = rating.groups.map((group) => ({
                label: FEEDBACK.relationshipGroup[group.relationship],
                value: group.average === null ? 0 : group.average / 1000,
                valueText: group.withheld
                  ? FEEDBACK.results.chartWithheld
                  : group.average === null
                    ? FEEDBACK.results.chartNone
                    : FEEDBACK.results.chartValue(ONE_DECIMAL.format(group.average / 1000), group.count ?? 0),
                ...(group.withheld ? { tone: 'neutral' as const } : {}),
              }));
              return (
                <li key={rating.questionId} className="motion-rise" style={stagger(index)}>
                  <Card heading={label} headingLevel={3}>
                    <BarChart
                      label={FEEDBACK.results.chartLabel(label)}
                      data={bars}
                      max={5}
                      {...(rating.overall.average === null ? {} : { summary: FEEDBACK.results.chartSummary(ONE_DECIMAL.format(rating.overall.average / 1000)) })}
                    />
                  </Card>
                </li>
              );
            })}
          </CardGrid>
        </Section>
      ) : null}

      {!full ? <CommentsSection data={data} /> : <ResponsesSection data={data} />}
    </Page>
  );
}

function CommentsSection({ data }: { data: WsFeedbackResults }): ReactNode {
  const textQuestions = data.questions.filter((question) => question.kind === 'text');
  const withComments = textQuestions.filter((question) => data.comments.some((comment) => comment.questionId === question.id));
  return (
    <Section title={FEEDBACK.results.comments.title} note={FEEDBACK.results.comments.note}>
      {withComments.length === 0 ? (
        <PageEmpty title={FEEDBACK.results.comments.title} level={3}>
          {FEEDBACK.results.comments.empty}
        </PageEmpty>
      ) : (
        <CardGrid columns={2} as="list">
          {withComments.map((question, index) => (
            <li key={question.id} className="motion-rise" style={stagger(index)}>
              <Card heading={question.text} headingLevel={3}>
                <ul className={styles.commentList} role="list">
                  {data.comments
                    .filter((comment) => comment.questionId === question.id)
                    .map((comment, position) => (
                      <li key={position} className={styles.comment}>
                        <span className={styles.commentHead}>
                          <StatusChip>{FEEDBACK.relationshipGroup[comment.relationship]}</StatusChip>
                          {comment.author === null ? null : <span className={styles.personName}>{comment.author.displayName}</span>}
                        </span>
                        <PlainText text={comment.text} />
                      </li>
                    ))}
                </ul>
              </Card>
            </li>
          ))}
        </CardGrid>
      )}
    </Section>
  );
}

function ResponsesSection({ data }: { data: WsFeedbackResults }): ReactNode {
  return (
    <Section title={FEEDBACK.results.responses.title} note={FEEDBACK.results.responses.note}>
      {data.responses.length === 0 ? (
        <PageEmpty title={FEEDBACK.results.responses.title} level={3}>
          {FEEDBACK.results.responses.empty}
        </PageEmpty>
      ) : (
        <CardGrid columns={2} as="list">
          {data.responses.map((response, index) => (
            <li key={`${response.reviewer.id}`} className="motion-rise" style={stagger(index)}>
              <Card
                heading={response.reviewer.displayName}
                headingLevel={3}
                description={FEEDBACK.relationship[response.relationship]}
                actions={
                  <StatusChip tone={response.state === 'submitted' ? 'positive' : 'neutral'} icon={response.state === 'submitted' ? 'check' : 'dash'}>
                    {FEEDBACK.status.reviewer[response.state]}
                  </StatusChip>
                }
              >
                {response.state === 'declined' ? (
                  <p className={styles.muted}>{response.declineReason === null ? FEEDBACK.results.declined : FEEDBACK.results.declinedWhy(response.declineReason)}</p>
                ) : response.state === 'pending' ? (
                  <p className={styles.muted}>{FEEDBACK.results.pending}</p>
                ) : response.withheld ? (
                  <p className={styles.muted}>{FEEDBACK.results.heldBack}</p>
                ) : (
                  <>
                  <dl className={styles.answers}>
                    {data.questions.map((question) => {
                      const answer = response.answers.find((entry) => entry.questionId === question.id);
                      return (
                        <div key={question.id} className={styles.answer}>
                          <dt className={styles.answerQuestion}>{question.text}</dt>
                          <dd className={styles.answerValue}>
                            {answer === undefined ? FEEDBACK.results.noAnswer : answer.rating !== null ? FEEDBACK.results.ratingOf(answer.rating) : <PlainText text={answer.text ?? ''} />}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                  {response.submittedAt === null ? null : <p className={styles.muted}>{FEEDBACK.results.submittedOn(formatDateTime(response.submittedAt))}</p>}
                  </>
                )}
              </Card>
            </li>
          ))}
        </CardGrid>
      )}
    </Section>
  );
}
