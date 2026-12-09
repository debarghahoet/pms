// Parts the goals page, its drawer and its skeleton share, so the loading state stands in the same boxes as the loaded
// one: the four headline figures, the filters, the status and stage chips, and the list's columns. It is imported by
// ./skeleton.tsx, so it is in the eager bundle and stays small.
import type { WsOkrContext, WsOkrList, WsOkrObjectiveSummary, WsOkrStatus } from '@pms/contracts/api';
import { Avatar, BarChart, Card, cx, Delta, Link, ProgressBar, type ProgressTone, Select, SelectItem, SkeletonBar, StatusChip, type StatusTone, Toolbar, type DataTableColumn } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { CardGrid } from '../../shared/layout.tsx';
import { Kpi } from '../_kit/Kpi.tsx';
import { MoreOptions } from '../_kit/parts.tsx';
import { formatDate, istDateOf } from '../../format.ts';
import { GOALS, type GoalsView } from './copy.ts';
import { goalsHref, type GoalsSearch } from './model.ts';
import styles from './goals.module.css';

export const STATUS_TONE: Readonly<Record<WsOkrStatus, StatusTone>> = { on_track: 'positive', at_risk: 'warning', off_track: 'danger' };
export const BAR_TONE: Readonly<Record<WsOkrStatus, ProgressTone>> = { on_track: 'positive', at_risk: 'warning', off_track: 'danger' };
const STATUS_ICON = { on_track: 'check-circle', at_risk: 'triangle', off_track: 'error' } as const;

/** A status as a chip: always a word, the tone and the shape only support it. */
export function StatusPill({ status }: { status: WsOkrStatus }): ReactNode {
  return (
    <StatusChip tone={STATUS_TONE[status]} icon={STATUS_ICON[status]}>
      {GOALS.statuses[status]}
    </StatusChip>
  );
}

type Stage = Pick<WsOkrObjectiveSummary, 'state' | 'approvalState'>;

/** Where the goal is: a draft says where it is in approval; the others say active, closed or cancelled. */
export function stageOf(goal: Stage): { label: string; tone: StatusTone } {
  if (goal.state === 'draft') {
    if (goal.approvalState === 'submitted') return { label: GOALS.states.submitted, tone: 'info' };
    if (goal.approvalState === 'returned') return { label: GOALS.states.returned, tone: 'warning' };
    return { label: GOALS.states.draft, tone: 'neutral' };
  }
  return { label: GOALS.states[goal.state], tone: 'neutral' };
}

export function StagePill({ goal }: { goal: Stage }): ReactNode {
  const stage = stageOf(goal);
  return <StatusChip tone={stage.tone}>{stage.label}</StatusChip>;
}

export function PersonCell({ name }: { name: string }): ReactNode {
  return (
    <span className={styles.person}>
      <Avatar name={name} size="sm" />
      <span className={styles.name}>{name}</span>
    </span>
  );
}

/** A goal's first cell: its title, and under it what kind of goal it is (or the note it was returned with). */
export function GoalCell({ goal }: { goal: WsOkrObjectiveSummary }): ReactNode {
  const sub =
    goal.state === 'draft' && goal.approvalState === 'returned' && goal.decisionNote !== null
      ? GOALS.subline.returned(goal.decisionNote)
      : goal.level === 'company'
        ? GOALS.subline.company
        : goal.level === 'department'
          ? GOALS.subline.department(goal.orgUnit?.name ?? null)
          : GOALS.subline.individual(null);
  return (
    <span className={styles.words}>
      <span className={styles.name}>{goal.title}</span>
      <span className={styles.muted}>{sub}</span>
    </span>
  );
}

export function ProgressCell({ goal }: { goal: WsOkrObjectiveSummary }): ReactNode {
  return (
    <span className={styles.meter}>
      <ProgressBar label={GOALS.progressLabel(goal.title)} value={goal.progress} hideLabel size="sm" tone={BAR_TONE[goal.status]} />
    </span>
  );
}

type Column = Omit<DataTableColumn<WsOkrObjectiveSummary>, 'cell'>;

/** The list's columns without their cells: the loaded table adds them, the skeleton leaves them empty. */
export function columnsFor(view: GoalsView | 'approvals'): readonly Column[] {
  const goal: Column = { id: 'goal', header: GOALS.columns.goal, width: view === 'drafts' ? '48%' : '34%' };
  const owner: Column = { id: 'owner', header: GOALS.columns.owner, width: '16%' };
  const progress: Column = { id: 'progress', header: GOALS.columns.progress, width: '18%' };
  const status: Column = { id: 'status', header: GOALS.columns.status, width: '12%' };
  const weight: Column = { id: 'weight', header: GOALS.columns.weight, width: '8%', align: 'end' };
  const updated: Column = { id: 'updated', header: GOALS.columns.updated, width: '12%' };
  if (view === 'drafts') return [goal, { id: 'stage', header: GOALS.columns.stage, width: '22%' }, { ...weight, width: '12%' }, { ...updated, width: '18%' }];
  if (view === 'mine') return [goal, progress, status, weight, updated];
  if (view === 'team') return [goal, owner, progress, status, weight, updated];
  return [goal, owner, progress, status, updated];
}

/** A business date from an instant, as lists show it. */
export const updatedOn = (instant: string): string => formatDate(istDateOf(instant), { dense: true });

export interface TilesProps {
  summary: WsOkrList['summary'] | null;
  previous: WsOkrList['previous'] | undefined;
  search: GoalsSearch;
  /**
   * What a manager has waiting for approval: a number, null while it loads or when it could not be read, and undefined for
   * someone who approves nothing (their fourth figure is the goals off track).
   */
  waiting: number | null | undefined;
}

/**
 * The four figures above a list: the average progress against the quarter before, the goals on track and at risk as a
 * share of all, and, for a manager, what waits for their approval (for everyone else, the goals off track). Each is a link
 * to the goals behind it. `summary` is null while loading, and the tiles keep their boxes.
 */
export function Tiles({ summary, previous, search, waiting }: TilesProps): ReactNode {
  const loading = summary === null;
  const total = summary?.total ?? 0;
  const goalsWith = (status: WsOkrStatus | undefined): string => goalsHref(search, { status, objective: undefined, new: undefined, parent: undefined });
  const share = (n: number): string => GOALS.tiles.share(n, total);
  const offTrack = summary?.offTrack ?? 0;
  return (
    <CardGrid columns={4} dense>
      <Kpi
        label={GOALS.tiles.average}
        value={summary?.averageProgress ?? 0}
        unit="%"
        loading={loading}
        meter={{ value: summary?.averageProgress ?? 0, label: GOALS.tiles.average }}
        helper={
          previous === null || previous === undefined || previous.total === 0 || summary === null ? (
            GOALS.tiles.noEarlier
          ) : (
            <Delta value={summary.averageProgress - previous.averageProgress} unit={GOALS.tiles.points} period={GOALS.tiles.vsLast} />
          )
        }
        href={goalsWith(undefined)}
        linkText={GOALS.tiles.showAll}
      />
      <Kpi
        label={GOALS.tiles.onTrack}
        value={summary?.onTrack ?? 0}
        unit={GOALS.tiles.ofTotal(total)}
        tone={summary !== null && summary.onTrack > 0 ? 'positive' : 'neutral'}
        loading={loading}
        helper={share(summary?.onTrack ?? 0)}
        href={goalsWith('on_track')}
        linkText={GOALS.tiles.showOnTrack}
      />
      <Kpi
        label={GOALS.tiles.atRisk}
        value={summary?.atRisk ?? 0}
        unit={GOALS.tiles.ofTotal(total)}
        tone={summary !== null && summary.atRisk > 0 ? 'warning' : 'neutral'}
        loading={loading}
        helper={offTrack > 0 && waiting !== undefined ? GOALS.tiles.plusOff(offTrack) : share(summary?.atRisk ?? 0)}
        href={goalsWith('at_risk')}
        linkText={GOALS.tiles.showAtRisk}
      />
      {waiting === undefined ? (
        <Kpi
          label={GOALS.tiles.offTrack}
          value={offTrack}
          unit={GOALS.tiles.ofTotal(total)}
          tone={summary !== null && offTrack > 0 ? 'danger' : 'neutral'}
          loading={loading}
          helper={share(offTrack)}
          href={goalsWith('off_track')}
          linkText={GOALS.tiles.showOffTrack}
        />
      ) : (
        <Kpi
          label={GOALS.tiles.waiting}
          value={waiting}
          unit={GOALS.tiles.goalsUnit}
          tone={waiting !== null && waiting > 0 ? 'warning' : 'neutral'}
          loading={loading}
          helper={waiting === null ? GOALS.tiles.waitingFailed : waiting > 0 ? GOALS.tiles.waitingSome : GOALS.tiles.waitingNone}
          href={goalsHref(search, { view: 'team', status: undefined, objective: undefined, new: undefined, parent: undefined })}
          linkText={GOALS.tiles.reviewThem}
        />
      )}
    </CardGrid>
  );
}

/** The goals by status as one stacked bar, behind a disclosure so the list stays on the first screen. */
export function StatusBreakdown({ summary }: { summary: WsOkrList['summary'] | null }): ReactNode {
  // loading keeps the closed disclosure's row; the chart is not drawn until there are figures
  if (summary === null) {
    return (
      <MoreOptions label={GOALS.breakdown.show}>
        <SkeletonBar width="100%" />
      </MoreOptions>
    );
  }
  return (
    <MoreOptions label={GOALS.breakdown.show}>
      <BarChart
        label={GOALS.breakdown.title}
        variant="stacked"
        data={[
          { label: GOALS.statuses.on_track, value: summary.onTrack, tone: 'positive' },
          { label: GOALS.statuses.at_risk, value: summary.atRisk, tone: 'warning' },
          { label: GOALS.statuses.off_track, value: summary.offTrack, tone: 'danger' },
        ]}
        summary={GOALS.breakdown.summary(summary.onTrack, summary.total)}
      />
    </MoreOptions>
  );
}

export interface FiltersProps {
  search: GoalsSearch;
  /** The quarter the list shows. */
  period: string;
  periods: readonly string[];
}

const STATUS_OPTIONS = [
  { id: 'all', name: GOALS.filters.allStatuses },
  { id: 'on_track', name: GOALS.statuses.on_track },
  { id: 'at_risk', name: GOALS.statuses.at_risk },
  { id: 'off_track', name: GOALS.statuses.off_track },
] as const;

/** The quarter and the status, in the URL. */
export function Filters({ search, period, periods }: FiltersProps): ReactNode {
  const router = useRouter();
  const go = (change: Partial<GoalsSearch>): void => void router.navigate({ href: goalsHref(search, { objective: undefined, new: undefined, parent: undefined, ...change }) });
  const options = (periods.includes(period) ? periods : [...periods, period]).map((key) => ({ id: key, name: `${GOALS.period(key)} (${GOALS.periodMonths(key)})` }));
  return (
    <Toolbar aria-label={GOALS.filters.label}>
      <Select<{ id: string; name: string }>
        className={cx(styles.filter)}
        label={GOALS.filters.period}
        items={options}
        value={period}
        onChange={(key) => go({ period: key === null ? undefined : String(key) })}
      >
        {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
      </Select>
      <Select<{ id: string; name: string }>
        className={cx(styles.filter)}
        label={GOALS.filters.status}
        items={STATUS_OPTIONS}
        value={search.status ?? 'all'}
        onChange={(key) => go({ status: key === 'on_track' || key === 'at_risk' || key === 'off_track' ? key : undefined })}
      >
        {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
      </Select>
    </Toolbar>
  );
}

/** The quarters a filter offers, from the context, or just the current one when it could not be read. */
export const periodKeys = (context: WsOkrContext | null, current: string): readonly string[] => (context === null ? [current] : context.periods.map((p) => p.key));

/** The approvals list's columns, without their cells (the page adds them; the skeleton leaves them empty). */
export const APPROVAL_COLUMNS = [
  { id: 'goal', header: GOALS.columns.goal, width: '38%' },
  { id: 'owner', header: GOALS.columns.owner, width: '20%' },
  { id: 'submitted', header: GOALS.columns.submitted, width: '16%' },
  { id: 'actions', header: GOALS.columns.actions, width: '26%', align: 'end', hideHeader: true },
] as const satisfies readonly Column[];

/**
 * The weights of the person's goals in the quarter: how much of the 100 is assigned (drafts count), and the way to the
 * drafts. `total` is null while loading, and the card keeps its box.
 */
export function WeightLine({ total, search }: { total: number | null; search: GoalsSearch }): ReactNode {
  return (
    <Card padding="sm">
      <div className={styles.weight}>
        <div className={styles.weightBar}>
          {total === null ? (
            <SkeletonBar width="100%" />
          ) : (
            <ProgressBar label={GOALS.tiles.weight} value={total} valueText={`${total} ${GOALS.tiles.ofHundred}`} tone={total === 100 ? 'positive' : 'accent'} />
          )}
        </div>
        <span className={styles.muted}>{total === null ? <SkeletonBar width="45%" /> : GOALS.tiles.weightLeft(Math.max(0, 100 - total))}</span>
        <Link variant="standalone" href={goalsHref(search, { view: 'drafts', status: undefined, objective: undefined, new: undefined, parent: undefined })}>
          {GOALS.tiles.reviewDrafts}
        </Link>
      </div>
    </Card>
  );
}
