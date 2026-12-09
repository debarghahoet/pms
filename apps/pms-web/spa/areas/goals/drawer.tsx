// A goal's details in a drawer over the list, tied to `?objective=` so the address opens it and Back closes it. One
// drawer serves every task on the goal: it reads, and it switches its body and footer to the edit form, a key result's
// form, a progress update or a return note (never a second overlay; only a confirmation may sit on top). Which actions
// it offers come from the server (`can`), never from a guess.
import {
  WS_OKR_ENDPOINTS,
  WS_OKR_LIMITS,
  type WsOkrKeyResult,
  type WsOkrObjectiveDetail,
} from '@pms/contracts/api';
import { Button, cx, Dialog, Drawer, InlineMessage, Menu, PlainText, ProgressBar, SkeletonBar, SummaryList, Tabs, TextArea, Timeline, toast, type TimelineEntry } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../apiClient.ts';
import { formatDate, formatDateTime } from '../../format.ts';
import { PageEmptyInline } from './inline.tsx';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { useWrite, writeMessage } from '../../shared/write.ts';
import { GOALS } from './copy.ts';
import { EditObjectiveForm, FORM_ID, GOAL_READS, KeyResultForm, LatestStatus, overLimit, ReturnForm, UpdateForm } from './forms.tsx';
import { formatCount, formatValue, type GoalsSearch } from './model.ts';
import { activityQuery, commentsQuery, objectiveQuery, updatesQuery } from './queries.ts';
import { BAR_TONE, PersonCell, StagePill, StatusPill, updatedOn } from './parts.tsx';
import styles from './goals.module.css';

type Mode = { kind: 'view' } | { kind: 'edit' } | { kind: 'kr'; kr: WsOkrKeyResult | null } | { kind: 'update'; kr: WsOkrKeyResult } | { kind: 'return' };
type Confirm = 'close' | 'cancel' | 'withdraw' | { removeKr: WsOkrKeyResult } | null;

export interface ObjectiveDrawerProps {
  /** The goal in the URL, or undefined while the drawer is closed. */
  id: string | undefined;
  /** The title the list already has, so the drawer is named before its read arrives. */
  listTitle: string | undefined;
  search: GoalsSearch;
  onOpenChange: (isOpen: boolean) => void;
  /** Starts a new goal aligned under this one, in place of this drawer. */
  onAlign: (parentId: string, level: 'department' | 'individual') => void;
  /** Opens another goal in this drawer in place of this one (the history keeps one entry, so Close and Back still close it). */
  onHop: (id: string) => void;
}

export function ObjectiveDrawer({ id, listTitle, onOpenChange, onAlign, onHop }: ObjectiveDrawerProps): ReactNode {
  const { api } = useWorkspace();
  // keep the last goal on screen while the drawer slides away, and start each goal on its details
  const [shown, setShown] = useState(id);
  const [mode, setMode] = useState<Mode>({ kind: 'view' });
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [formPending, setFormPending] = useState(false);
  const onPending = useCallback((pending: boolean) => setFormPending(pending), []);
  if (id !== undefined && id !== shown) setShown(id);
  const viewOnly = useViewOnly();
  const read = useQuery({ ...objectiveQuery(api, shown ?? ''), enabled: shown !== undefined });
  const detail = read.data ?? null;
  const toView = useCallback(() => setMode({ kind: 'view' }), []);

  const objectiveId = shown ?? '';
  const submit = useWrite<undefined>(
    (client, _unused: undefined, idempotencyKey) => client.request(WS_OKR_ENDPOINTS['API-204'], { params: { id: objectiveId }, idempotencyKey }).then((answer) => answer.data),
    { invalidates: GOAL_READS, onDone: () => {
        toast.success(GOALS.actions.submitted, { description: GOALS.actions.submittedBody });
      },
    },
  );
  const approve = useWrite<undefined>(
    (client, _unused: undefined, idempotencyKey) =>
      client.request(WS_OKR_ENDPOINTS['API-205'], { params: { id: objectiveId }, body: { decision: 'approve' }, idempotencyKey }).then((answer) => answer.data),
    { invalidates: GOAL_READS, onDone: () => {
        toast.success(GOALS.approvals.approved, { description: GOALS.approvals.approvedBody });
      },
    },
  );
  const changeState = useWrite(
    (client, state: 'active' | 'closed' | 'cancelled', idempotencyKey) =>
      client.request(WS_OKR_ENDPOINTS['API-206'], { params: { id: objectiveId }, body: { state }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: GOAL_READS,
      onDone: (_data, state) => {
        setConfirm(null);
        if (state === 'active') toast.success(GOALS.confirm.reopen.done);
        else if (state === 'closed') toast.success(GOALS.confirm.close.done);
        else {
          toast.success(detail?.objective.state === 'draft' ? GOALS.confirm.withdraw.done : GOALS.confirm.cancel.done);
          onOpenChange(false);
        }
      },
    },
  );
  const removeKr = useWrite(
    (client, krId: string, idempotencyKey) => client.request(WS_OKR_ENDPOINTS['API-209'], { params: { id: krId }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: GOAL_READS,
      onDone: () => {
        setConfirm(null);
        toast.success(GOALS.confirm.removeKr.done);
      },
    },
  );

  // another goal starts on its details, with no refusal left over from the one before
  const { reset: resetSubmit } = submit;
  const { reset: resetApprove } = approve;
  const { reset: resetState } = changeState;
  const { reset: resetRemove } = removeKr;
  useEffect(() => {
    if (id === undefined) return;
    setMode({ kind: 'view' });
    setConfirm(null);
    resetSubmit();
    resetApprove();
    resetState();
    resetRemove();
  }, [id, resetSubmit, resetApprove, resetState, resetRemove]);

  const o = detail?.objective;
  const inForm = mode.kind !== 'view';
  const title = inForm
    ? mode.kind === 'edit'
      ? GOALS.form.editTitle
      : mode.kind === 'kr'
        ? mode.kr === null
          ? GOALS.kr.addTitle
          : GOALS.kr.editTitle
        : mode.kind === 'update'
          ? GOALS.update.title
          : GOALS.approvals.returnTitle
    : (o?.title ?? listTitle ?? GOALS.drawer.fallbackTitle);
  const submitLabel =
    mode.kind === 'edit' ? [GOALS.form.save, GOALS.form.saving] : mode.kind === 'kr' ? (mode.kr === null ? [GOALS.kr.add, GOALS.kr.adding] : [GOALS.kr.save, GOALS.kr.saving]) : mode.kind === 'update' ? [GOALS.update.save, GOALS.update.saving] : [GOALS.approvals.returnConfirm, GOALS.approvals.returning];

  const can = detail?.can;
  // while viewing as someone every item says why it can't be chosen (the server would refuse the write)
  const lock = viewOnly ? { disabledReason: GOALS.viewOnly } : {};
  const stateItems = [
    ...(o?.state === 'active' ? [{ id: 'close', label: GOALS.actions.close, ...lock }] : []),
    ...(o?.state === 'closed' ? [{ id: 'reopen', label: GOALS.actions.reopen, ...lock }] : []),
    ...(o?.state === 'draft'
      ? [{ id: 'withdraw', label: GOALS.actions.withdraw, tone: 'danger' as const, ...lock }]
      : [{ id: 'cancel', label: GOALS.actions.cancelGoal, tone: 'danger' as const, ...lock }]),
  ];
  const footer = inForm ? (
    <>
      <Button onPress={toView}>
        {GOALS.cancel}
      </Button>
      <Button variant="primary" type="submit" form={FORM_ID} isPending={formPending} pendingLabel={submitLabel[1] ?? ''} {...viewOnlyProps(viewOnly)}>
        {submitLabel[0]}
      </Button>
    </>
  ) : (
    <>
      <Button slot="close">{GOALS.close}</Button>
      {can?.changeState === true ? (
        <Menu
          label={GOALS.actions.more}
          items={stateItems}
          align="end"
          onAction={(action) => {
            if (action === 'reopen') changeState.mutate('active');
            else setConfirm(action === 'close' ? 'close' : action === 'withdraw' ? 'withdraw' : 'cancel');
          }}
        />
      ) : null}
      {can?.edit === true ? (
        <Button onPress={() => setMode({ kind: 'edit' })} {...viewOnlyProps(viewOnly)}>
          {GOALS.actions.edit}
        </Button>
      ) : null}
      {can?.decide === true ? (
        <>
          <Button onPress={() => setMode({ kind: 'return' })} {...viewOnlyProps(viewOnly)}>
            {GOALS.approvals.returnIt}
          </Button>
          <Button variant="primary" isPending={approve.isPending} pendingLabel={GOALS.confirm.working} onPress={() => approve.mutate(undefined)} {...viewOnlyProps(viewOnly)}>
            {GOALS.approvals.approve}
          </Button>
        </>
      ) : null}
      {can?.submit === true ? (
        <Button variant="primary" isPending={submit.isPending} pendingLabel={GOALS.actions.submitting} onPress={() => submit.mutate(undefined)} {...viewOnlyProps(viewOnly)}>
          {GOALS.actions.submit}
        </Button>
      ) : null}
    </>
  );

  const confirmTitle =
    confirm === 'close' ? GOALS.confirm.close.title(o?.title ?? '') : confirm === 'cancel' ? GOALS.confirm.cancel.title(o?.title ?? '') : confirm === 'withdraw' ? GOALS.confirm.withdraw.title(o?.title ?? '') : confirm === null ? '' : GOALS.confirm.removeKr.title(confirm.removeKr.title);
  const confirmBody =
    confirm === 'close' ? GOALS.confirm.close.body : confirm === 'cancel' ? GOALS.confirm.cancel.body : confirm === 'withdraw' ? GOALS.confirm.withdraw.body : GOALS.confirm.removeKr.body;
  const confirmLabel = confirm === 'close' ? GOALS.confirm.close.confirm : confirm === 'cancel' ? GOALS.confirm.cancel.confirm : confirm === 'withdraw' ? GOALS.confirm.withdraw.confirm : GOALS.confirm.removeKr.confirm;
  const confirming = changeState.isPending || removeKr.isPending;
  const refusal = writeMessage(changeState.error) ?? writeMessage(removeKr.error) ?? writeMessage(submit.error) ?? writeMessage(approve.error);

  return (
    <>
      <Drawer
        title={title}
        {...(inForm && o !== undefined ? { description: o.title } : {})}
        size="md"
        isOpen={id !== undefined}
        onOpenChange={onOpenChange}
        isDismissable={!formPending}
        isKeyboardDismissDisabled={formPending}
        footer={footer}
      >
        {shown === undefined ? null : read.isError ? (
          <MissingOrFailed error={read.error} onRetry={() => void read.refetch()} />
        ) : detail === null ? (
          <DrawerSkeleton />
        ) : mode.kind === 'edit' ? (
          <EditObjectiveForm detail={detail} onDone={toView} onPending={onPending} />
        ) : mode.kind === 'kr' ? (
          <KeyResultForm detail={detail} kr={mode.kr} onDone={toView} onPending={onPending} />
        ) : mode.kind === 'update' ? (
          <UpdateForm kr={mode.kr} onDone={toView} onPending={onPending} />
        ) : mode.kind === 'return' ? (
          <ReturnForm id={detail.objective.id} onDone={() => onOpenChange(false)} onPending={onPending} />
        ) : (
          <Details detail={detail} viewOnly={viewOnly} onHop={onHop} setMode={setMode} onRemove={(kr) => setConfirm({ removeKr: kr })} onAlign={onAlign} />
        )}
        {mode.kind === 'view' && refusal !== null ? (
          <InlineMessage variant="error" live>
            {refusal}
          </InlineMessage>
        ) : null}
      </Drawer>
      <Dialog
        variant="confirm"
        title={confirmTitle}
        description={confirmBody}
        isOpen={confirm !== null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
        isKeyboardDismissDisabled={confirming}
        actions={
          <>
            <Button slot="close" autoFocus>
              {typeof confirm === 'object' && confirm !== null ? GOALS.confirm.removeKr.keep : GOALS.confirm.keep}
            </Button>
            <Button
              variant="danger"
              isPending={confirming}
              pendingLabel={GOALS.confirm.working}
              {...viewOnlyProps(viewOnly)}
              onPress={() => {
                if (typeof confirm === 'object' && confirm !== null) removeKr.mutate(confirm.removeKr.id);
                else changeState.mutate(confirm === 'close' ? 'closed' : 'cancelled');
              }}
            >
              {confirmLabel}
            </Button>
          </>
        }
      />
    </>
  );
}

function MissingOrFailed({ error, onRetry }: { error: unknown; onRetry: () => void }): ReactNode {
  const gone = error instanceof ApiError && error.kind === 'rejected' && (error.code === 'NOT_FOUND' || error.code === 'FORBIDDEN');
  return gone ? (
    <InlineMessage variant="info">{GOALS.drawer.missing}</InlineMessage>
  ) : (
    <InlineMessage
      variant="error"
      actions={
        <Button size="sm" onPress={onRetry}>
          {GOALS.tryAgain}
        </Button>
      }
    >
      {GOALS.drawer.failed}
    </InlineMessage>
  );
}

/** The drawer while the goal is read: bars in the boxes of the loaded sections, so nothing moves on arrival. */
function DrawerSkeleton(): ReactNode {
  return (
    <div className={styles.drawer} aria-busy="true" data-skeleton="shown">
      <div className={styles.loadingBlock}>
        <SkeletonBar width="40%" />
        <SkeletonBar width="85%" />
        <SkeletonBar width="70%" />
        <SkeletonBar width="60%" />
      </div>
      <div className={styles.loadingBlock}>
        <SkeletonBar width="100%" />
        <SkeletonBar width="90%" />
        <SkeletonBar width="95%" />
      </div>
    </div>
  );
}

// --- the details ------------------------------------------------------------------------------------------------------

interface DetailsProps {
  detail: WsOkrObjectiveDetail;
  viewOnly: boolean;
  onHop: (id: string) => void;
  setMode: (mode: Mode) => void;
  onRemove: (kr: WsOkrKeyResult) => void;
  onAlign: ObjectiveDrawerProps['onAlign'];
}

function Details({ detail, viewOnly, onHop, setMode, onRemove, onAlign }: DetailsProps): ReactNode {
  const o = detail.objective;
  const [tab, setTab] = useState('keyResults');
  const returned = o.state === 'draft' && o.approvalState === 'returned' && o.decisionNote !== null;
  return (
    <div className={styles.drawer}>
      <div className={styles.block}>
        <div className={styles.chips}>
          <StagePill goal={o} />
          {o.state === 'active' || o.state === 'closed' ? <StatusPill status={o.status} /> : null}
        </div>
        {returned ? <InlineMessage variant="warning">{GOALS.drawer.returnedNote(o.decidedBy?.displayName ?? '', o.decisionNote ?? '')}</InlineMessage> : null}
        {o.state === 'draft' && o.approvalState === 'submitted' ? <InlineMessage variant="info">{GOALS.drawer.waiting}</InlineMessage> : null}
        {o.state === 'draft' && o.approvalState !== 'submitted' && !returned ? <InlineMessage variant="info">{GOALS.drawer.draftNote}</InlineMessage> : null}
        <ProgressBar label={GOALS.drawer.progress} value={o.progress} valueText={GOALS.drawer.progressText(o.progress)} tone={BAR_TONE[o.status]} />
        <SummaryList
          items={[
            { term: GOALS.drawer.owner, value: <PersonCell name={o.owner.displayName} /> },
            { term: GOALS.drawer.period, value: `${GOALS.period(o.periodKey)} (${formatDate(o.periodFrom, { dense: true })} to ${formatDate(o.periodTo, { dense: true })})` },
            ...(o.level === 'individual'
              ? [{ term: GOALS.drawer.weight, value: GOALS.drawer.weightValue(o.weight), ...(detail.weight === null ? {} : { help: GOALS.drawer.weightLeft(detail.weight.remaining) }) }]
              : []),
            {
              term: GOALS.drawer.alignedTo,
              value:
                detail.parent === null ? (
                  GOALS.drawer.notAligned
                ) : (
                  <HopButton id={detail.parent.id} onHop={onHop}>
                    {detail.parent.title}
                  </HopButton>
                ),
            },
            { term: GOALS.drawer.createdBy, value: o.createdBy.displayName },
          ]}
        />
        <div>
          <h3 className={styles.blockTitle}>{GOALS.drawer.description}</h3>
          {o.description.trim() === '' ? <p className={styles.muted}>{GOALS.drawer.noDescription}</p> : <PlainText text={o.description} />}
        </div>
      </div>

      <div className={styles.block}>
        <h3 className={styles.blockTitle}>{GOALS.drawer.children.title}</h3>
        {detail.children.length === 0 ? (
          <p className={styles.muted}>{GOALS.drawer.children.none}</p>
        ) : (
          <ul className={styles.children} role="list">
            {detail.children.map((child) => (
              <li key={child.id} className={styles.child}>
                <span className={styles.words}>
                  <HopButton id={child.id} onHop={onHop}>
                    {child.title}
                  </HopButton>
                  <span className={styles.muted}>
                    {child.owner.displayName} · {child.progress}%
                  </span>
                </span>
                <StatusPill status={child.status} />
              </li>
            ))}
          </ul>
        )}
        {detail.can.alignChild ? (
          <div>
            <Button size="sm" onPress={() => onAlign(o.id, o.level === 'company' ? 'department' : 'individual')} {...viewOnlyProps(viewOnly)}>
              {GOALS.drawer.children.add}
            </Button>
          </div>
        ) : null}
      </div>

      <Tabs
        aria-label={GOALS.drawer.tabs.label}
        tabs={[
          { id: 'keyResults', label: GOALS.drawer.tabs.keyResults, count: detail.keyResults.length },
          { id: 'updates', label: GOALS.drawer.tabs.updates },
          { id: 'comments', label: GOALS.drawer.tabs.comments },
          { id: 'log', label: GOALS.drawer.tabs.log },
        ]}
        selectedKey={tab}
        onSelectionChange={setTab}
      >
        {(selected) =>
          selected === 'updates' ? (
            <UpdatesPanel id={o.id} />
          ) : selected === 'comments' ? (
            <CommentsPanel id={o.id} viewOnly={viewOnly} />
          ) : selected === 'log' ? (
            <LogPanel id={o.id} />
          ) : (
            <KeyResultsPanel detail={detail} viewOnly={viewOnly} setMode={setMode} onRemove={onRemove} />
          )
        }
      </Tabs>
    </div>
  );
}

/** A goal named in the drawer, which opens it in place of this one: a button, so the move replaces the history entry. */
function HopButton({ id, onHop, children }: { id: string; onHop: (id: string) => void; children: ReactNode }): ReactNode {
  return (
    <Button variant="quiet" size="sm" className={cx(styles.hop)} onPress={() => onHop(id)}>
      {children}
    </Button>
  );
}

function KeyResultsPanel({ detail, viewOnly, setMode, onRemove }: { detail: WsOkrObjectiveDetail; viewOnly: boolean; setMode: (mode: Mode) => void; onRemove: (kr: WsOkrKeyResult) => void }): ReactNode {
  const { can, keyResults } = detail;
  const add = (
    <Button size="sm" onPress={() => setMode({ kind: 'kr', kr: null })} {...viewOnlyProps(viewOnly)}>
      {GOALS.kr.add}
    </Button>
  );
  if (keyResults.length === 0) {
    return (
      <PageEmptyInline title={GOALS.kr.empty.title} action={can.addKeyResult ? add : null}>
        {can.addKeyResult ? GOALS.kr.empty.bodyCan : GOALS.kr.empty.body}
      </PageEmptyInline>
    );
  }
  return (
    <div className={styles.block}>
      <ul className={styles.krList} role="list">
        {keyResults.map((kr) => (
          <li key={kr.id} className={styles.kr}>
            <div className={styles.krHead}>
              <span className={styles.words}>
                <span className={styles.name}>{kr.title}</span>
                <span className={styles.muted}>
                  {GOALS.kr.owner(kr.owner.displayName)}
                  {kr.dueOn === null ? '' : ` · ${GOALS.kr.due(formatDate(kr.dueOn, { dense: true }))}`}
                  {` · ${GOALS.kr.weightOf(formatCount(kr.weight))}`}
                </span>
              </span>
              {can.edit ? (
                <Menu
                  label={GOALS.kr.menu}
                  variant="quiet"
                  size="sm"
                  align="end"
                  items={[
                    { id: 'edit', label: GOALS.kr.edit, ...(viewOnly ? { disabledReason: GOALS.viewOnly } : {}) },
                    { id: 'remove', label: GOALS.kr.remove, tone: 'danger', ...(viewOnly ? { disabledReason: GOALS.viewOnly } : {}) },
                  ]}
                  onAction={(action) => (action === 'edit' ? setMode({ kind: 'kr', kr }) : onRemove(kr))}
                />
              ) : null}
            </div>
            <ProgressBar
              label={kr.title}
              hideLabel
              value={kr.progress}
              valueText={GOALS.kr.valueText(formatValue(kr.metric, kr.unit, kr.currentValue), formatValue(kr.metric, kr.unit, kr.targetValue))}
              tone={kr.status === null ? 'accent' : BAR_TONE[kr.status]}
            />
            <div className={styles.krFoot}>
              <span className={styles.chips}>
                <LatestStatus status={kr.status} />
                {kr.lastUpdatedAt === null ? null : <span className={styles.muted}>{GOALS.kr.updatedOn(updatedOn(kr.lastUpdatedAt))}</span>}
              </span>
              {kr.canUpdate ? (
                <Button size="sm" onPress={() => setMode({ kind: 'update', kr })} {...viewOnlyProps(viewOnly)}>
                  {GOALS.kr.update}
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {can.addKeyResult ? <div>{add}</div> : null}
    </div>
  );
}

function PanelState({ read, failed, children }: { read: { isPending: boolean; isError: boolean; refetch: () => unknown }; failed: string; children: ReactNode }): ReactNode {
  if (read.isError) {
    return (
      <InlineMessage
        variant="error"
        actions={
          <Button size="sm" onPress={() => void read.refetch()}>
            {GOALS.tryAgain}
          </Button>
        }
      >
        {failed}
      </InlineMessage>
    );
  }
  if (read.isPending) {
    return (
      <div className={styles.loadingBlock} aria-busy="true">
        <SkeletonBar width="60%" />
        <SkeletonBar width="90%" />
        <SkeletonBar width="75%" />
      </div>
    );
  }
  return children;
}

const when = (instant: string): string => formatDateTime(instant);

function UpdatesPanel({ id }: { id: string }): ReactNode {
  const { api } = useWorkspace();
  const read = useQuery(updatesQuery(api, id));
  const entries: TimelineEntry[] = (read.data?.items ?? []).map((u) => ({
    id: u.id,
    title: GOALS.updates.entry(u.keyResultTitle, formatValue(u.metric, u.unit, u.value), GOALS.statuses[u.status]),
    meta: `${u.author.displayName} · ${when(u.createdAt)}`,
    ...(u.note === '' ? {} : { body: u.note }),
  }));
  return (
    <PanelState read={read} failed={GOALS.updates.failed}>
      <Timeline label={GOALS.updates.label} entries={entries} empty={<PageEmptyInline title={GOALS.updates.empty.title}>{GOALS.updates.empty.body}</PageEmptyInline>} />
    </PanelState>
  );
}

function LogPanel({ id }: { id: string }): ReactNode {
  const { api } = useWorkspace();
  const read = useQuery(activityQuery(api, id));
  const entries: TimelineEntry[] = (read.data?.items ?? []).map((a) => ({ id: a.id, title: a.summary, meta: `${a.actor.displayName} · ${when(a.createdAt)}` }));
  return (
    <PanelState read={read} failed={GOALS.log.failed}>
      <Timeline label={GOALS.log.label} entries={entries} empty={<PageEmptyInline title={GOALS.log.empty.title}>{GOALS.log.empty.body}</PageEmptyInline>} />
    </PanelState>
  );
}

function CommentsPanel({ id, viewOnly }: { id: string; viewOnly: boolean }): ReactNode {
  const { api, session } = useWorkspace();
  const read = useQuery(commentsQuery(api, id));
  const [text, setText] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const post = useWrite(
    (client, body: string, idempotencyKey) => client.request(WS_OKR_ENDPOINTS['API-213'], { params: { id }, body: { body }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: GOAL_READS,
      onDone: () => {
        setText('');
        toast.success(GOALS.comments.posted);
      },
    },
  );
  const remove = useWrite(
    (client, commentId: string, idempotencyKey) => client.request(WS_OKR_ENDPOINTS['API-214'], { params: { id: commentId }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: GOAL_READS,
      onDone: () => {
        setDeleting(null);
        toast.success(GOALS.confirm.deleteComment.done);
      },
    },
  );
  const entries: TimelineEntry[] = (read.data?.items ?? []).map((c) => ({
    id: c.id,
    title: c.author.id === session.person.id ? GOALS.comments.you : c.author.displayName,
    meta: when(c.createdAt),
    body: (
      <div className={styles.commentRow}>
        <p className={styles.commentBody}>{c.body}</p>
        {c.canDelete ? (
          <Button size="sm" variant="quiet" onPress={() => setDeleting(c.id)} {...viewOnlyProps(viewOnly)}>
            {GOALS.comments.delete}
          </Button>
        ) : null}
      </div>
    ),
  }));
  const message = writeMessage(post.error);
  const tooLong = overLimit(text.trim(), WS_OKR_LIMITS.comment);
  return (
    <div className={styles.block}>
      <PanelState read={read} failed={GOALS.comments.failed}>
        <Timeline label={GOALS.comments.label} entries={entries} empty={<PageEmptyInline title={GOALS.comments.empty.title}>{GOALS.comments.empty.body}</PageEmptyInline>} />
      </PanelState>
      <form
        className={styles.comment}
        onSubmit={(event) => {
          event.preventDefault();
          if (text.trim() !== '' && tooLong === undefined) post.mutate(text.trim());
        }}
      >
        <TextArea label={GOALS.comments.field} value={text} onChange={setText} {...(tooLong === undefined ? {} : { errorMessage: tooLong })} />
        <Button type="submit" variant="secondary" isPending={post.isPending} pendingLabel={GOALS.comments.posting} {...viewOnlyProps(viewOnly)}>
          {GOALS.comments.post}
        </Button>
        {message === null ? null : (
          <InlineMessage variant="error" live>
            {message}
          </InlineMessage>
        )}
      </form>
      <Dialog
        variant="confirm"
        title={GOALS.confirm.deleteComment.title}
        description={GOALS.confirm.deleteComment.body}
        isOpen={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        isKeyboardDismissDisabled={remove.isPending}
        actions={
          <>
            <Button slot="close" autoFocus>
              {GOALS.confirm.deleteComment.keep}
            </Button>
            <Button variant="danger" isPending={remove.isPending} pendingLabel={GOALS.confirm.working} {...viewOnlyProps(viewOnly)} onPress={() => deleting !== null && remove.mutate(deleting)}>
              {GOALS.confirm.deleteComment.confirm}
            </Button>
          </>
        }
      />
    </div>
  );
}
