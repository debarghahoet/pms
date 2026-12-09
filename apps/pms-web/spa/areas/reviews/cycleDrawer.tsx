// A cycle's drawer, opened by `?detail=`: where it stands, who has done what, the one action that moves it on (asked
// again in a dialog, the only overlay allowed over a drawer), and the form that gives chosen people more time, inline.
import { WS_REVIEW_LIMITS, WS_REVIEWS_ENDPOINTS, type WsReviewCycleDetail, type WsReviewCycleSummary, type WsReviewState } from '@pms/contracts/api';
import { Button, Checkbox, CheckboxGroup, DataTable, DateInput, Dialog, Drawer, InlineMessage, ProgressBar, RadioGroup, Radio, SkeletonBar, StatusChip, SummaryList, toast } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useRef, useState } from 'react';
import { ApiError } from '../../apiClient.ts';
import { formatDate, istToday } from '../../format.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { invalidFields, useWrite, writeMessage } from '../../shared/write.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { REVIEWS } from './copy.ts';
import { nextState, percentOf } from './model.ts';
import { cycleQuery } from './queries.ts';
import { PersonCell, StageChip } from './parts.tsx';
import styles from './reviews.module.css';

const D = REVIEWS.cycles.drawer;
const EXTEND = REVIEWS.cycles.extend;

export interface CycleDrawerProps {
  /** The cycle's id from the URL, or undefined while closed. */
  id: string | undefined;
  /** The row the list already has for this id: it names the drawer before its own read arrives. */
  summary: WsReviewCycleSummary | undefined;
  onOpenChange: (isOpen: boolean) => void;
}

const words = (date: string | null, today: string): string => (date === null ? REVIEWS.noDue : formatDate(date, { today }));

export function CycleDrawer({ id, summary, onOpenChange }: CycleDrawerProps): ReactNode {
  const { api } = useWorkspace();
  const viewOnly = useViewOnly();
  const today = istToday();
  // keep what the drawer showed while it slides away, so it does not empty first
  const last = useRef<string | undefined>(id);
  if (id !== undefined) last.current = id;
  const shownId = id ?? last.current;
  const read = useQuery({ ...cycleQuery(api, shownId ?? ''), enabled: shownId !== undefined });
  const detail = read.data;
  const [confirming, setConfirming] = useState(false);

  const advance = useWrite(
    (client, from: WsReviewState, idempotencyKey) => client.request(WS_REVIEWS_ENDPOINTS['API-289'], { params: { id: shownId ?? '' }, body: { from }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: [['reviews'], ['home']],
      onDone: (data, from) => {
        setConfirming(false);
        const step = REVIEWS.cycles.advance[from];
        toast.success(typeof step.done === 'function' ? step.done(data.published) : step.done);
      },
    },
  );

  const cycle = detail?.cycle;
  const state = cycle?.state ?? summary?.state;
  const next = state === undefined ? null : nextState(state);
  const missing = read.error instanceof ApiError && read.error.kind === 'rejected' && (read.error.code === 'NOT_FOUND' || read.error.code === 'FORBIDDEN');
  const nothingToPublish = state === 'calibration' && detail !== undefined && detail.counts.graded === 0;
  const reasonId = 'cycle-advance-reason';

  let body: ReactNode;
  if (read.isError && detail === undefined) {
    body = missing ? (
      <InlineMessage variant="info">{D.missing}</InlineMessage>
    ) : (
      <InlineMessage variant="error" actions={<Button size="sm" onPress={() => void read.refetch()}>{REVIEWS.tryAgain}</Button>}>
        {D.failed}
      </InlineMessage>
    );
  } else {
    body = <CycleBody detail={detail ?? null} summary={summary} today={today} viewOnly={viewOnly} />;
  }

  const withoutFinal = detail === undefined ? 0 : Math.max(0, detail.counts.total - detail.counts.graded);
  const step = state === undefined || next === null ? null : REVIEWS.cycles.advance[state];

  return (
    <Drawer
      title={cycle?.name ?? summary?.name ?? D.title}
      description={state === undefined ? undefined : REVIEWS.stageNote[state]}
      size="lg"
      isOpen={id !== undefined}
      onOpenChange={onOpenChange}
      isDismissable={!advance.isPending}
      isKeyboardDismissDisabled={advance.isPending}
      footer={
        <>
          <Button slot="close">{D.close}</Button>
          {step === null || state === undefined ? null : (
            <Button
              variant="primary"
              onPress={() => setConfirming(true)}
              {...(nothingToPublish ? { disabledReasonId: reasonId } : viewOnlyProps(viewOnly))}
            >
              {step.action}
            </Button>
          )}
          {nothingToPublish ? <span id={reasonId} className={styles.muted}>{REVIEWS.cycles.advance.nothingToPublish}</span> : null}
        </>
      }
    >
      {body}
      {step !== null && state !== undefined && cycle !== undefined ? (
        <Dialog
          variant="confirm"
          title={step.title(cycle.name)}
          description={state === 'calibration' ? REVIEWS.cycles.advance.calibration.body(detail?.counts.graded ?? 0, withoutFinal) : (step.body as string)}
          isOpen={confirming}
          onOpenChange={setConfirming}
          isKeyboardDismissDisabled={advance.isPending}
          actions={
            <>
              <Button slot="close" autoFocus>
                {REVIEWS.cycles.advance.cancel}
              </Button>
              <Button variant="primary" isPending={advance.isPending} pendingLabel={REVIEWS.cycles.advance.working} onPress={() => advance.mutate(state)} {...viewOnlyProps(viewOnly)}>
                {step.action}
              </Button>
            </>
          }
        >
          {writeMessage(advance.error) ? (
            <InlineMessage variant="error" live>
              {writeMessage(advance.error)}
            </InlineMessage>
          ) : null}
        </Dialog>
      ) : null}
    </Drawer>
  );
}

interface BodyProps {
  detail: WsReviewCycleDetail | null;
  summary: WsReviewCycleSummary | undefined;
  today: string;
  viewOnly: boolean;
}

function CycleBody({ detail, summary, today, viewOnly }: BodyProps): ReactNode {
  const cycle = detail?.cycle ?? summary;
  const counts = detail?.counts ?? summary?.counts;
  const total = counts?.total ?? 0;
  const bar = (label: string, done: number) => <ProgressBar label={label} value={percentOf(done, total)} valueText={REVIEWS.cycles.progress(done, total)} />;
  const bars = counts === undefined ? null : (
    <div className={styles.stack}>
      {bar(REVIEWS.cycles.tiles.self, counts.selfSubmitted)}
      {bar(REVIEWS.cycles.tiles.manager, counts.managerSubmitted)}
      {bar(REVIEWS.cycles.tiles.graded, counts.graded)}
    </div>
  );
  return (
    <div className={styles.drawerBody}>
      <SummaryList
        items={[
          { term: D.stage, value: cycle ? <StageChip state={cycle.state} /> : <SkeletonBar width="30%" /> },
          { term: D.period, value: cycle ? REVIEWS.period(formatDate(cycle.periodFrom, { today }), formatDate(cycle.periodTo, { today })) : <SkeletonBar width="50%" /> },
          { term: D.selfDue, value: cycle ? words(cycle.selfDueOn, today) : <SkeletonBar width="40%" /> },
          { term: D.managerDue, value: cycle ? words(cycle.managerDueOn, today) : <SkeletonBar width="40%" /> },
        ]}
      />
      {bars}
      <section className={styles.stack} aria-labelledby="cycle-people">
        <div className={styles.tight}>
          <h3 id="cycle-people" className={styles.heading}>{D.people}</h3>
          <p className={styles.note}>{D.peopleNote}</p>
        </div>
        <DataTable
          caption={D.peopleCaption}
          density="compact"
          loading={detail === null}
          rows={detail?.people ?? []}
          rowKey={(row) => row.id}
          empty={<InlineMessage variant="info">{D.empty}</InlineMessage>}
          columns={[
            { id: 'person', header: D.columns.person, width: '44%', cell: (row) => <PersonCell name={row.subject.displayName} line={row.manager?.displayName ?? D.noManager} /> },
            { id: 'self', header: D.columns.self, width: '28%', cell: (row) => (row.selfSubmitted ? <StatusChip tone="positive">{D.done}</StatusChip> : <StatusChip>{D.waiting}</StatusChip>) },
            { id: 'assessment', header: D.columns.assessment, width: '28%', cell: (row) => (row.managerSubmitted ? <StatusChip tone="positive">{D.done}</StatusChip> : <StatusChip>{D.waiting}</StatusChip>) },
          ]}
        />
      </section>
      {detail !== null ? <ExtendForm key={`${detail.cycle.id}:${detail.cycle.state}`} detail={detail} today={today} viewOnly={viewOnly} /> : null}
    </div>
  );
}

function ExtendForm({ detail, today, viewOnly }: { detail: WsReviewCycleDetail; today: string; viewOnly: boolean }): ReactNode {
  const { state } = detail.cycle;
  const kinds = state === 'manager_review' ? (['manager'] as const) : state === 'draft' || state === 'self_review' ? (['self', 'manager'] as const) : ([] as const);
  const [kind, setKind] = useState<'self' | 'manager'>(kinds[0] ?? 'manager');
  const [chosen, setChosen] = useState<string[]>([]);
  const [dueOn, setDueOn] = useState('');
  const [shown, setShown] = useState<{ people?: string; date?: string }>({});

  const extend = useWrite(
    (client, body: { kind: 'self' | 'manager'; reviewIds: string[]; dueOn: string }, idempotencyKey) =>
      client.request(WS_REVIEWS_ENDPOINTS['API-291'], { params: { id: detail.cycle.id }, body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: [['reviews']],
      onDone: (data) => {
        setChosen([]);
        setDueOn('');
        toast.success(EXTEND.done(data.updated));
      },
    },
  );
  if (kinds.length === 0) return null;

  const current = kind === 'self' ? detail.cycle.selfDueOn : detail.cycle.managerDueOn;
  const people = detail.people.filter((person) => (kind === 'self' ? !person.selfSubmitted : !person.managerSubmitted));
  // the date must be later than the cycle's and than each chosen person's own, as the server checks
  const latestChosen = people
    .filter((person) => chosen.includes(person.id))
    .map((person) => (kind === 'self' ? person.selfDueOn : person.managerDueOn))
    .reduce<string | null>((latest, due) => (due !== null && (latest === null || due > latest) ? due : latest), current);
  const submit = (): void => {
    const found = {
      ...(chosen.length === 0 ? { people: EXTEND.choose } : chosen.length > WS_REVIEW_LIMITS.extend ? { people: EXTEND.tooMany } : {}),
      ...(dueOn === '' || dueOn < today || (latestChosen !== null && dueOn <= latestChosen) ? { date: EXTEND.dateRequired } : {}),
    };
    setShown(found);
    if (Object.keys(found).length === 0) extend.mutate({ kind, reviewIds: chosen, dueOn });
  };
  const message = invalidFields(extend.error).includes('dueOn') ? EXTEND.dateRequired : writeMessage(extend.error);
  return (
    <section className={styles.stack} aria-labelledby="cycle-extend">
      <div className={styles.tight}>
        <h3 id="cycle-extend" className={styles.heading}>{EXTEND.title}</h3>
        <p className={styles.note}>{EXTEND.note}</p>
      </div>
      {kinds.length > 1 ? (
        <RadioGroup
          label={EXTEND.kind}
          value={kind}
          onChange={(value) => {
            setKind(value === 'self' ? 'self' : 'manager');
            setChosen([]);
          }}
          layout="inline"
        >
          <Radio value="self">{EXTEND.self}</Radio>
          <Radio value="manager">{EXTEND.manager}</Radio>
        </RadioGroup>
      ) : null}
      <CheckboxGroup label={EXTEND.people} value={chosen} onChange={setChosen} {...(shown.people ? { errorMessage: shown.people } : {})}>
        <div className={styles.checks}>
          {people.map((person) => {
            const due = kind === 'self' ? person.selfDueOn : person.managerDueOn;
            const extended = kind === 'self' ? person.selfExtended : person.managerExtended;
            return <Checkbox key={person.id} value={person.id} label={`${person.subject.displayName} · ${words(due, today)}${extended ? ` · ${REVIEWS.extended}` : ''}`} />;
          })}
        </div>
      </CheckboxGroup>
      <DateInput label={EXTEND.date} value={dueOn} onChange={setDueOn} {...(shown.date ? { errorMessage: shown.date } : {})} />
      <div className={styles.buttons}>
        <Button isPending={extend.isPending} pendingLabel={EXTEND.working} onPress={submit} {...viewOnlyProps(viewOnly)}>
          {EXTEND.submit}
        </Button>
      </div>
      {message ? (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      ) : null}
    </section>
  );
}
