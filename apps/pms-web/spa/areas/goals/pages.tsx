// The goals area's chunk. One page, `/goals`, with a tab for each view (My goals, Drafts, Team, Department, Company and
// the alignment tree), a quarter and a status filter, the headline figures, and a goal's details in a drawer tied to
// `?objective=` (the new-goal drawer is `?new=`). The data comes with the route (its loader), so the page renders once,
// with it; the drawer reads the one goal it shows.
import type { WsOkrContext, WsOkrObjectiveSummary } from '@pms/contracts/api';
import { WS_OKR_ENDPOINTS, WS_OKR_LIMITS } from '@pms/contracts/api';
import { Button, DataTable, Dialog, InlineMessage, ProgressBar, Tabs, TextArea, toast, Tree, type TreeNode } from '@pms/ui';
import { getRouteApi, useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { PageError, Page, PageEmpty, Section } from '../../shared/layout.tsx';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { useWrite, writeMessage } from '../../shared/write.ts';
import { CreateDrawer } from './create.tsx';
import { GOALS, type GoalsView } from './copy.ts';
import { ObjectiveDrawer } from './drawer.tsx';
import { GOAL_READS, overLimit } from './forms.tsx';
import { goalsHref, type GoalsSearch } from './model.ts';
import { APPROVAL_COLUMNS, BAR_TONE, columnsFor, Filters, GoalCell, PersonCell, periodKeys, ProgressCell, StagePill, StatusPill, StatusBreakdown, Tiles, updatedOn, WeightLine } from './parts.tsx';
import { tabsFor } from './tabs.ts';
import styles from './goals.module.css';

const goalsApi = getRouteApi('/signed-in/goals');

export function GoalsPage(): ReactNode {
  const { list, context, approvals } = goalsApi.useLoaderData();
  const search = goalsApi.useSearch();
  const navigate = useNavigate();
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const details = useSearchOverlay('objective');
  const creating = useSearchOverlay('new');
  const manager = session.capabilities.includes('workspace.manager') || session.capabilities.includes('workspace.admin');
  const view = search.view ?? 'mine';

  if (list.data === null) {
    return (
      <Page title={GOALS.title}>
        <PageError>{GOALS.failed}</PageError>
      </Page>
    );
  }
  const data = list.data;
  const ctx = context.data;
  const shownTitle = data.items.find((item) => item.id === details.value)?.title ?? approvals?.data?.items.find((item) => item.id === details.value)?.title;
  const newLevel = creating.value === 'company' || creating.value === 'department' || creating.value === 'individual' ? creating.value : undefined;

  const body = (
    <div className={styles.stack}>
      {view === 'drafts' ? null : <Tiles summary={data.summary} previous={data.previous} search={search} waiting={manager ? (approvals?.data?.items.length ?? null) : undefined} />}
      {view === 'drafts' ? null : <StatusBreakdown summary={data.summary} />}
      {view === 'mine' && data.summary.weightTotal !== null ? <WeightLine total={data.summary.weightTotal} search={search} /> : null}
      <Filters search={search} period={data.periodKey} periods={periodKeys(ctx, data.periodKey)} />
      {view === 'team' ? (
        approvals?.data != null ? (
          <Approvals items={approvals.data.items} search={search} viewOnly={viewOnly} />
        ) : (
          // the waiting list couldn't be read: say so in its own place, with the way to read it again, never a silent gap
          <Section title={GOALS.approvals.title} note={GOALS.approvals.note}>
            <PageError>{GOALS.approvals.failed}</PageError>
          </Section>
        )
      ) : null}
      <div data-tour="goals.list">
        <GoalsList view={view} items={data.items} summaryTotal={data.summary.total} period={data.periodKey} search={search} context={ctx} truncated={data.truncated} onCreate={creating.open} />
      </div>
    </div>
  );

  return (
    <Page
      title={GOALS.title}
      actions={
        <Button variant="primary" data-tour="goals.primary" onPress={() => creating.open('individual')} {...viewOnlyProps(viewOnly)}>
          {GOALS.newGoal}
        </Button>
      }
    >
      {list.outOfDate || context.outOfDate || approvals?.outOfDate === true ? <PageError variant="warning" /> : null}
      <div data-tour="goals.views">
        <Tabs
          aria-label={GOALS.tabs.label}
          tabs={tabsFor(manager || view === 'team')}
          selectedKey={view}
          onSelectionChange={(key) => void navigate({ href: goalsHref(search, { view: key as GoalsView, objective: undefined, new: undefined, parent: undefined }) })}
        >
          {body}
        </Tabs>
      </div>
      <ObjectiveDrawer
        id={newLevel === undefined ? details.value : undefined}
        listTitle={shownTitle}
        search={search}
        onOpenChange={details.onOpenChange}
        onAlign={(parentId, level) => void navigate({ to: '.', search: (prev: Record<string, unknown>) => ({ ...prev, objective: undefined, new: level, parent: parentId }) })}
        onHop={(goalId) => void navigate({ to: '.', search: (prev: Record<string, unknown>) => ({ ...prev, objective: goalId }), replace: true })}
      />
      <CreateDrawer level={newLevel} parentId={search.parent} period={data.periodKey} context={ctx} onOpenChange={creating.onOpenChange} />
    </Page>
  );
}

// --- the list ---------------------------------------------------------------------------------------------------------

interface ListProps {
  view: GoalsView;
  items: readonly WsOkrObjectiveSummary[];
  summaryTotal: number;
  period: string;
  search: GoalsSearch;
  context: WsOkrContext | null;
  truncated: boolean;
  onCreate: (level: string) => void;
}

/** The goals as a table, or as the alignment tree; or the designed empty state, with its one action. */
function GoalsList({ view, items, summaryTotal, period, search, context, truncated, onCreate }: ListProps): ReactNode {
  const viewOnly = useViewOnly();
  const navigate = useNavigate();
  if (items.length === 0) {
    if (search.status !== undefined && summaryTotal > 0) {
      return (
        <PageEmpty
          title={GOALS.empty.status.title}
          reserveRows={6}
          action={
            <Button onPress={() => void navigate({ href: goalsHref(search, { status: undefined }) })}>{GOALS.empty.status.action}</Button>
          }
        >
          {GOALS.empty.status.body}
        </PageEmpty>
      );
    }
    const label = GOALS.period(period);
    const action = (text: string, level: string) => (
      <Button onPress={() => onCreate(level)} {...viewOnlyProps(viewOnly)}>
        {text}
      </Button>
    );
    if (view === 'department') {
      const can = context?.can.department === true;
      return (
        <PageEmpty title={GOALS.empty.department.title(label)} reserveRows={6} action={can ? action(GOALS.empty.department.action, 'department') : null}>
          {can ? GOALS.empty.department.bodyCan : GOALS.empty.department.body}
        </PageEmpty>
      );
    }
    if (view === 'company') {
      const can = context?.can.company === true;
      return (
        <PageEmpty title={GOALS.empty.company.title(label)} reserveRows={6} action={can ? action(GOALS.empty.company.action, 'company') : null}>
          {can ? GOALS.empty.company.bodyCan : GOALS.empty.company.body}
        </PageEmpty>
      );
    }
    if (view === 'team') {
      return (
        <PageEmpty title={GOALS.empty.team.title(label)} reserveRows={6} action={action(GOALS.empty.team.action, 'individual')}>
          {GOALS.empty.team.body}
        </PageEmpty>
      );
    }
    if (view === 'drafts') {
      return (
        <PageEmpty title={GOALS.empty.drafts.title} reserveRows={6} action={action(GOALS.newGoal, 'individual')}>
          {GOALS.empty.drafts.body}
        </PageEmpty>
      );
    }
    if (view === 'alignment') {
      return (
        <PageEmpty title={GOALS.empty.alignment.title(label)} reserveRows={5} action={action(GOALS.newGoal, context?.can.company === true ? 'company' : 'individual')}>
          {GOALS.empty.alignment.body}
        </PageEmpty>
      );
    }
    return (
      <PageEmpty title={GOALS.empty.mine.title(label)} reserveRows={6} action={action(GOALS.newGoal, 'individual')}>
        {GOALS.empty.mine.body}
      </PageEmpty>
    );
  }
  return (
    <>
      {view === 'alignment' ? <AlignmentTree items={items} search={search} /> : <GoalsTable view={view} items={items} search={search} />}
      {truncated ? <p className={styles.muted}>{GOALS.truncated}</p> : null}
    </>
  );
}

function GoalsTable({ view, items, search }: { view: GoalsView | 'approvals'; items: readonly WsOkrObjectiveSummary[]; search: GoalsSearch }): ReactNode {
  const cells: Record<string, (goal: WsOkrObjectiveSummary) => ReactNode> = {
    goal: (goal) => <GoalCell goal={goal} />,
    owner: (goal) => <PersonCell name={goal.owner.displayName} />,
    progress: (goal) => <ProgressCell goal={goal} />,
    status: (goal) => <StatusPill status={goal.status} />,
    stage: (goal) => <StagePill goal={goal} />,
    weight: (goal) => <span className={styles.numbers}>{goal.level === 'individual' ? `${goal.weight}%` : '–'}</span>,
    updated: (goal) => <span className={styles.numbers}>{updatedOn(goal.updatedAt)}</span>,
  };
  return (
    <div className="motion-rise">
      <DataTable
        caption={GOALS.tableCaption[view]}
        columns={columnsFor(view).map((column) => ({ ...column, cell: cells[column.id] ?? (() => null) }))}
        rows={items}
        rowKey={(goal) => goal.id}
        rowHref={(goal) => goalsHref(search, { objective: goal.id, new: undefined, parent: undefined })}
      />
    </div>
  );
}

// --- the alignment tree -----------------------------------------------------------------------------------------------

/** The flat list as a hierarchy: a goal under its parent when the parent is listed, else at the top. */
function treeOf(items: readonly WsOkrObjectiveSummary[], search: GoalsSearch): TreeNode[] {
  const ids = new Set(items.map((item) => item.id));
  const kids = new Map<string, WsOkrObjectiveSummary[]>();
  const roots: WsOkrObjectiveSummary[] = [];
  for (const item of items) {
    if (item.parentId !== null && ids.has(item.parentId)) kids.set(item.parentId, [...(kids.get(item.parentId) ?? []), item]);
    else roots.push(item);
  }
  const node = (goal: WsOkrObjectiveSummary): TreeNode => ({
    id: goal.id,
    textValue: goal.title,
    label: (
      <span className={styles.words}>
        <span className={styles.name}>{goal.title}</span>
        <span className={styles.muted}>
          {goal.level === 'department' ? (goal.orgUnit?.name ?? GOALS.levels.department) : GOALS.levels[goal.level]} · {GOALS.tree.owner(goal.owner.displayName)}
        </span>
      </span>
    ),
    trailing: (
      <span className={styles.treeMeta}>
        <span className={styles.treeBar}>
          <ProgressBar label={GOALS.progressLabel(goal.title)} value={goal.progress} hideLabel size="sm" tone={BAR_TONE[goal.status]} />
        </span>
        <StatusPill status={goal.status} />
      </span>
    ),
    href: goalsHref(search, { objective: goal.id, new: undefined, parent: undefined }),
    children: (kids.get(goal.id) ?? []).map(node),
  });
  return roots.map(node);
}

function AlignmentTree({ items, search }: { items: readonly WsOkrObjectiveSummary[]; search: GoalsSearch }): ReactNode {
  const nodes = treeOf(items, search);
  // every goal that has others aligned under it starts open, so the whole hierarchy is in view
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(items.filter((item) => item.childCount > 0).map((item) => item.id)));
  return (
    <div className="motion-rise">
      <Tree label={GOALS.tree.label} nodes={nodes} expandedKeys={expanded} onExpandedChange={setExpanded} />
    </div>
  );
}

// --- waiting for approval ---------------------------------------------------------------------------------------------

function Approvals({ items, search, viewOnly }: { items: readonly WsOkrObjectiveSummary[]; search: GoalsSearch; viewOnly: boolean }): ReactNode {
  const [returning, setReturning] = useState<WsOkrObjectiveSummary | null>(null);
  const [note, setNote] = useState('');
  const [needNote, setNeedNote] = useState(false);
  // approved at once on the screen: the row leaves as the press lands, and comes back with its message if refused
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const approve = useWrite<string>(
    (client, id: string, idempotencyKey) => client.request(WS_OKR_ENDPOINTS['API-205'], { params: { id }, body: { decision: 'approve' }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: GOAL_READS,
      onDone: () => {
        toast.success(GOALS.approvals.approved, { description: GOALS.approvals.approvedBody });
      },
    },
  );
  const giveBack = useWrite(
    (client, variables: { id: string; note: string }, idempotencyKey) =>
      client.request(WS_OKR_ENDPOINTS['API-205'], { params: { id: variables.id }, body: { decision: 'return', note: variables.note }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: GOAL_READS,
      onDone: () => {
        setReturning(null);
        setNote('');
        toast.success(GOALS.approvals.returnedToast, { description: GOALS.approvals.returnedBody });
      },
    },
  );
  const shown = items.filter((item) => !gone.has(item.id));
  const noteError = (needNote && note.trim() === '' ? GOALS.approvals.needNote : undefined) ?? overLimit(note.trim(), WS_OKR_LIMITS.decisionNote);
  const cells: Record<string, (goal: WsOkrObjectiveSummary) => ReactNode> = {
    goal: (goal) => <GoalCell goal={goal} />,
    owner: (goal) => <PersonCell name={goal.owner.displayName} />,
    submitted: (goal) => <span className={styles.numbers}>{updatedOn(goal.updatedAt)}</span>,
    actions: (goal) => (
      <span className={styles.rowActions}>
        <Button
          size="sm"
          onPress={() => {
            // each goal's return starts clean: no note or refusal carried over from another one
            setReturning(goal);
            setNote('');
            setNeedNote(false);
            giveBack.reset();
          }}
          {...viewOnlyProps(viewOnly)}
        >
          {GOALS.approvals.returnIt}
        </Button>
        <Button
          size="sm"
          onPress={() => {
            setGone((current) => new Set([...current, goal.id]));
            approve.mutate(goal.id, {
              onError: () => setGone((current) => new Set([...current].filter((id) => id !== goal.id))),
            });
          }}
          {...viewOnlyProps(viewOnly)}
        >
          {GOALS.approvals.approve}
        </Button>
      </span>
    ),
  };
  const message = writeMessage(approve.error);
  return (
    <Section title={GOALS.approvals.title} note={GOALS.approvals.note}>
      {message === null ? null : (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      )}
      <DataTable
        caption={GOALS.tableCaption.approvals}
        columns={APPROVAL_COLUMNS.map((column) => ({ ...column, cell: cells[column.id] ?? (() => null) }))}
        rows={shown}
        rowKey={(goal) => goal.id}
        rowHref={(goal) => goalsHref(search, { objective: goal.id, new: undefined, parent: undefined })}
        empty={<PageEmpty title={GOALS.empty.approvals.title} level={3} reserveRows={6}>{GOALS.empty.approvals.body}</PageEmpty>}
      />
      <Dialog
        variant="form"
        title={GOALS.approvals.returnTitle}
        description={returning === null ? undefined : `${GOALS.approvals.returnBody} ${GOALS.approvals.returnGoal(returning.title)}`}
        isOpen={returning !== null}
        onOpenChange={(open) => {
          if (!open) setReturning(null);
        }}
        isKeyboardDismissDisabled={giveBack.isPending}
        actions={
          <>
            <Button slot="close">{GOALS.approvals.cancel}</Button>
            <Button
              variant="primary"
              isPending={giveBack.isPending}
              pendingLabel={GOALS.approvals.returning}
              {...viewOnlyProps(viewOnly)}
              onPress={() => {
                if (returning === null) return;
                if (note.trim() === '') {
                  setNeedNote(true);
                  return;
                }
                if (noteError !== undefined) return;
                giveBack.mutate({ id: returning.id, note: note.trim() });
              }}
            >
              {GOALS.approvals.returnConfirm}
            </Button>
          </>
        }
      >
        <TextArea
          label={GOALS.approvals.returnNote}
          description={GOALS.approvals.returnNoteHelp}
          value={note}
          onChange={setNote}
          isRequired
          autoFocus
          {...(noteError === undefined ? {} : { errorMessage: noteError })}
        />
        {writeMessage(giveBack.error) === null ? null : (
          <InlineMessage variant="error" live>
            {writeMessage(giveBack.error)}
          </InlineMessage>
        )}
      </Dialog>
    </Section>
  );
}
