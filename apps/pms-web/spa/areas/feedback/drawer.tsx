// A request's details in the drawer over the list (`?request=`): its facts, what the signed-in person may do with it
// (answer, decline, close, release, read the results), and for the manager chain the reviewers and their progress.
// The read is the drawer's own `useQuery`, so opening it never reads the lists again. Close, release and decline ask
// in a confirm Dialog over the drawer, the one stack allowed.
import { type WsFeedbackDetail, WS_FEEDBACK_ENDPOINTS, type WsFeedbackOverview } from '@pms/contracts/api';
import { Avatar, Button, Dialog, Drawer, InlineMessage, PlainText, ProgressBar, SkeletonBar, StatusChip, SummaryList, toast } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { ApiError } from '../../apiClient.ts';
import { formatDate, formatDateTime, istDateOf } from '../../format.ts';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWrite, writeMessage } from '../../shared/write.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { FEEDBACK } from './copy.ts';
import { DeclineDialog } from './decline.tsx';
import styles from './feedback.module.css';
import { dueText, RequestStateChip, ReviewerStateChip } from './parts.tsx';
import { detailQuery, resultsQuery } from './queries.ts';

const WRITES = { invalidates: [['feedback'], ['home']] } as const;

const isMissing = (error: unknown): boolean => error instanceof ApiError && error.kind === 'rejected' && (error.code === 'NOT_FOUND' || error.code === 'FORBIDDEN');

/** The drawer's title from what the list already holds, so it names itself before the read comes back. */
function titleFrom(overview: WsFeedbackOverview, id: string): string {
  const found = overview.toGive.find((row) => row.requestId === id)?.title ?? overview.aboutMe.find((row) => row.id === id)?.title ?? overview.requested.find((row) => row.id === id)?.title;
  if (found !== undefined) return found;
  const given = overview.given.find((row) => row.id === id);
  return given === undefined ? FEEDBACK.drawer.title : FEEDBACK.status.kind.given;
}

/** The confirm dialog over the drawer, for the request it was asked on: Back to another request never shows it. */
type Confirming = { what: 'close' | 'release' | 'decline'; id: string } | null;

export function RequestDrawer({ overview }: { overview: WsFeedbackOverview }): ReactNode {
  const { api } = useWorkspace();
  const navigate = useNavigate();
  const viewOnly = useViewOnly();
  const overlay = useSearchOverlay('request');
  const compose = useSearchOverlay('new');
  const id = overlay.value;
  const read = useQuery({ ...detailQuery(api, id ?? ''), enabled: id !== undefined });
  const detail = read.data;
  const [confirming, setConfirmingFor] = useState<Confirming>(null);
  // the drawer closed (Back included) or moved to another request: a confirm asked before is forgotten, so reopening
  // the same request never shows it again by itself (state adjusted while rendering, not in an effect)
  const [shownId, setShownId] = useState(id);
  if (shownId !== id) {
    setShownId(id);
    setConfirmingFor(null);
  }
  const asking = id !== undefined && confirming !== null && confirming.id === id && compose.value === undefined ? confirming.what : null;
  const setConfirming = (what: 'close' | 'release' | 'decline' | null): void => setConfirmingFor(what === null || id === undefined ? null : { what, id });

  const closeAnd = (message: string, description?: string) => () => {
    setConfirming(null);
    toast.success(message, description === undefined ? {} : { description });
  };
  const close = useWrite((client, requestId: string, key) => client.request(WS_FEEDBACK_ENDPOINTS['API-266'], { params: { id: requestId }, idempotencyKey: key }).then((a) => a.data), {
    ...WRITES,
    onDone: closeAnd(FEEDBACK.confirmClose.done),
  });
  const release = useWrite((client, requestId: string, key) => client.request(WS_FEEDBACK_ENDPOINTS['API-267'], { params: { id: requestId }, idempotencyKey: key }).then((a) => a.data), {
    ...WRITES,
    onDone: () => {
      setConfirming(null);
      toast.success(FEEDBACK.confirmRelease.done, { description: FEEDBACK.confirmRelease.doneNext(detail?.subject.displayName ?? '') });
    },
  });
  const busy = close.isPending || release.isPending;

  const open = detail?.state === 'open';
  const canAnswer = detail?.mine !== null && detail?.mine !== undefined && open === true;
  const canSeeResults = detail !== undefined && detail.view !== 'none';
  const footer =
    detail === undefined || id === undefined ? null : (
      <>
        {detail.canClose ? (
          <Button {...viewOnlyProps(viewOnly)} onPress={() => setConfirming('close')}>
            {FEEDBACK.drawer.close}
          </Button>
        ) : null}
        {detail.canRelease ? (
          <Button {...viewOnlyProps(viewOnly)} onPress={() => setConfirming('release')}>
            {FEEDBACK.drawer.release}
          </Button>
        ) : null}
        {canAnswer && detail.mine?.state === 'pending' ? (
          <Button {...viewOnlyProps(viewOnly)} onPress={() => setConfirming('decline')}>
            {FEEDBACK.drawer.decline}
          </Button>
        ) : null}
        {canSeeResults && detail.kind === 'request' ? (
          <Button variant={canAnswer ? 'secondary' : 'primary'} onPress={() => void navigate({ to: '/feedback/results/$id', params: { id } })}>
            {FEEDBACK.drawer.results}
          </Button>
        ) : null}
        {canAnswer && !viewOnly ? (
          <Button variant="primary" onPress={() => void navigate({ to: '/feedback/respond/$id', params: { id } })}>
            {detail.mine?.state === 'submitted' ? FEEDBACK.drawer.edit : FEEDBACK.drawer.answer}
          </Button>
        ) : null}
      </>
    );

  return (
    <>
      <Drawer
        title={id === undefined ? FEEDBACK.drawer.title : (detail?.title ?? titleFrom(overview, id))}
        isOpen={id !== undefined && compose.value === undefined}
        onOpenChange={overlay.onOpenChange}
        footer={footer}
      >
        {id === undefined ? null : read.isError ? (
          isMissing(read.error) ? (
            <InlineMessage variant="info">{FEEDBACK.drawer.missing}</InlineMessage>
          ) : (
            <InlineMessage variant="error" actions={<Button size="sm" onPress={() => void read.refetch()}>{FEEDBACK.drawer.tryAgain}</Button>}>
              {FEEDBACK.drawer.failed}
            </InlineMessage>
          )
        ) : (
          <DetailBody detail={detail ?? null} />
        )}
      </Drawer>

      <Dialog
        variant="confirm"
        title={FEEDBACK.confirmClose.title}
        description={FEEDBACK.confirmClose.body}
        isOpen={asking === 'close'}
        onOpenChange={(isOpen) => !isOpen && setConfirming(null)}
        isKeyboardDismissDisabled={busy}
        actions={
          <>
            <Button slot="close" autoFocus>
              {FEEDBACK.confirmClose.keep}
            </Button>
            <Button variant="danger" isPending={close.isPending} pendingLabel={FEEDBACK.confirmClose.closing} onPress={() => id !== undefined && close.mutate(id)}>
              {FEEDBACK.confirmClose.confirm}
            </Button>
          </>
        }
      >
        {writeMessage(close.error) ? <InlineMessage variant="error" live>{writeMessage(close.error)}</InlineMessage> : null}
      </Dialog>

      <Dialog
        variant="confirm"
        title={FEEDBACK.confirmRelease.title}
        description={(detail?.anonymity === 'anonymous' ? FEEDBACK.confirmRelease.bodyAnonymous : FEEDBACK.confirmRelease.body)(detail?.subject.displayName ?? '')}
        isOpen={asking === 'release'}
        onOpenChange={(isOpen) => !isOpen && setConfirming(null)}
        isKeyboardDismissDisabled={busy}
        actions={
          <>
            <Button slot="close" autoFocus>
              {FEEDBACK.confirmRelease.keep}
            </Button>
            <Button variant="danger" isPending={release.isPending} pendingLabel={FEEDBACK.confirmRelease.releasing} onPress={() => id !== undefined && release.mutate(id)}>
              {FEEDBACK.confirmRelease.confirm}
            </Button>
          </>
        }
      >
        {writeMessage(release.error) ? <InlineMessage variant="error" live>{writeMessage(release.error)}</InlineMessage> : null}
      </Dialog>

      <DeclineDialog requestId={id} isOpen={asking === 'decline'} onOpenChange={(isOpen) => !isOpen && setConfirming(null)} />
    </>
  );
}

/** The drawer's body. While it loads: the same rows with bars where the words will be, so nothing moves on arrival. */
function DetailBody({ detail }: { detail: WsFeedbackDetail | null }): ReactNode {
  if (detail === null) {
    return (
      <div className={styles.drawerBody} aria-busy="true">
        <SummaryList
          items={[
            { term: FEEDBACK.drawer.about, value: <SkeletonBar width="50%" /> },
            { term: FEEDBACK.drawer.requestedBy, value: <SkeletonBar width="45%" /> },
            { term: FEEDBACK.drawer.due, value: <SkeletonBar width="35%" /> },
            { term: FEEDBACK.drawer.status, value: <SkeletonBar width="25%" /> },
          ]}
        />
      </div>
    );
  }
  const given = detail.kind === 'given';
  const reviewerNote = detail.mine !== null && !given ? (detail.anonymity === 'anonymous' ? FEEDBACK.drawer.anonymousNote(detail.subject.displayName) : FEEDBACK.drawer.namedNote(detail.subject.displayName)) : null;
  const readerNote = detail.view === 'full' && !given ? (detail.anonymity === 'anonymous' ? FEEDBACK.drawer.anonymousNoteReader : FEEDBACK.drawer.namedNoteReader) : null;
  return (
    <div className={styles.drawerBody} data-motion="fade">
      <div className={styles.chips}>
        <RequestStateChip state={detail.state} />
        {given ? null : <StatusChip icon={detail.anonymity === 'anonymous' ? 'eye' : 'check'}>{FEEDBACK.status.anonymity[detail.anonymity]}</StatusChip>}
        {given ? <StatusChip icon={detail.sharedWithManager ? 'eye' : 'dash'}>{detail.sharedWithManager ? FEEDBACK.status.shared : FEEDBACK.status.notShared}</StatusChip> : null}
      </div>
      <SummaryList
        items={[
          { term: FEEDBACK.drawer.about, value: detail.subject.displayName },
          { term: given ? FEEDBACK.drawer.givenFrom : FEEDBACK.drawer.requestedBy, value: detail.requestedBy.displayName },
          ...(given ? [] : [{ term: FEEDBACK.drawer.due, value: dueText(detail.dueOn) }]),
          ...(detail.mine === null || given ? [] : [{ term: FEEDBACK.drawer.yourRole, value: FEEDBACK.relationship[detail.mine.relationship] }]),
          ...(detail.releasedAt === null ? [] : [{ term: FEEDBACK.table.released, value: formatDate(istDateOf(detail.releasedAt)) }]),
        ]}
      />
      {reviewerNote ?? readerNote ? <p className={styles.note}>{reviewerNote ?? readerNote}</p> : null}
      {detail.isSubject && detail.view === 'none' && !given ? <InlineMessage variant="info">{FEEDBACK.drawer.notReleased}</InlineMessage> : null}
      {given ? <GivenNote detail={detail} /> : null}
      {detail.mine !== null && !given ? <MineBlock detail={detail} mine={detail.mine} /> : null}
      {detail.progress !== null ? <ProgressBlock detail={detail} progress={detail.progress} /> : null}
    </div>
  );
}

function MineBlock({ detail, mine }: { detail: WsFeedbackDetail; mine: NonNullable<WsFeedbackDetail['mine']> }): ReactNode {
  return (
    <section className={styles.block} aria-label={FEEDBACK.drawer.yourAnswer}>
      <h3 className={styles.blockTitle}>{FEEDBACK.drawer.yourAnswer}</h3>
      <div className={styles.chips}>
        <ReviewerStateChip state={mine.state} requestState={detail.state} dueOn={detail.dueOn} />
        {mine.submittedAt === null ? null : <span className={styles.muted}>{FEEDBACK.drawer.submittedAt(formatDateTime(mine.submittedAt))}</span>}
      </div>
      {mine.state === 'pending' && detail.state === 'open' ? <p className={styles.muted}>{FEEDBACK.drawer.notStarted}</p> : null}
      {mine.withheld ? <InlineMessage variant="info">{FEEDBACK.drawer.withheld}</InlineMessage> : null}
      {mine.declineReason === null ? null : <p className={styles.muted}>{FEEDBACK.drawer.declinedReason(mine.declineReason)}</p>}
    </section>
  );
}

function ProgressBlock({ detail, progress }: { detail: WsFeedbackDetail; progress: NonNullable<WsFeedbackDetail['progress']> }): ReactNode {
  return (
    <section className={styles.block} aria-label={FEEDBACK.drawer.progress}>
      <h3 className={styles.blockTitle}>{FEEDBACK.drawer.progress}</h3>
      <ProgressBar
        label={FEEDBACK.drawer.progress}
        value={progress.invited === 0 ? 0 : (progress.submitted / progress.invited) * 100}
        valueText={FEEDBACK.drawer.progressText(progress.submitted, progress.invited)}
        hideLabel
      />
      {progress.declined > 0 ? <p className={styles.muted}>{FEEDBACK.drawer.declinedNote(progress.declined)}</p> : null}
      <h3 className={styles.blockTitle}>{FEEDBACK.drawer.reviewers}</h3>
      {detail.reviewers.length === 0 ? (
        <p className={styles.muted}>{FEEDBACK.drawer.noReviewers}</p>
      ) : (
        <ul className={styles.reviewerList} role="list">
          {detail.reviewers.map((reviewer) => (
            <li key={reviewer.person.id} className={styles.reviewerRow}>
              <Avatar name={reviewer.person.displayName} size="md" />
              <span className={styles.reviewerWords}>
                <span className={styles.personName}>{reviewer.person.displayName}</span>
                <span className={styles.personSub}>
                  {FEEDBACK.relationship[reviewer.relationship]}
                  {reviewer.declineReason === null ? '' : ` · ${FEEDBACK.drawer.declinedReason(reviewer.declineReason)}`}
                </span>
              </span>
              <ReviewerStateChip state={reviewer.state} requestState={detail.state} dueOn={detail.dueOn} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Given feedback's text: the subject and the manager chain read it from the results, its author from their own answer. */
function GivenNote({ detail }: { detail: WsFeedbackDetail }): ReactNode {
  const { api } = useWorkspace();
  const results = useQuery({ ...resultsQuery(api, detail.id), enabled: detail.view !== 'none' });
  const own = detail.mine?.answers[0]?.text ?? null;
  const fromResults = results.data?.view === 'full' ? (results.data.responses[0]?.answers[0]?.text ?? null) : (results.data?.comments[0]?.text ?? null);
  const text = detail.view === 'none' ? own : fromResults;
  const loading = detail.view !== 'none' && results.isPending;
  return (
    <section className={styles.block} aria-label={FEEDBACK.drawer.givenNote}>
      <h3 className={styles.blockTitle}>{detail.mine === null ? FEEDBACK.drawer.givenNote : FEEDBACK.drawer.youWrote}</h3>
      {loading ? (
        <p className={styles.noteBox}>
          <SkeletonBar width="90%" />
        </p>
      ) : results.isError ? (
        <InlineMessage variant="error">{FEEDBACK.drawer.failed}</InlineMessage>
      ) : detail.mine?.withheld === true ? (
        <InlineMessage variant="info">{FEEDBACK.drawer.withheld}</InlineMessage>
      ) : text === null ? null : (
        <div className={styles.noteBox}>
          <PlainText text={text} />
        </div>
      )}
      <p className={styles.muted}>{detail.sharedWithManager ? FEEDBACK.drawer.givenShared : FEEDBACK.drawer.givenPrivate}</p>
    </section>
  );
}
