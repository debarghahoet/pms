// The insights page's parts, shared by the page and its skeleton so both have the same boxes: a figure's tile, the
// attention list, the cards of the overview, and the people table's columns. Every figure is a link to the people
// behind it (a drawer, tied to `?figure=`). With `overview` null the parts draw the loading state: the same boxes, a
// bar where a word will be, and each chart as a hidden copy of itself, so a chart that arrives moves nothing.
import type { WsInsightsOverview, WsInsightsPerson, WsInsightsReviewStage } from '@pms/contracts/api';
import {
  Avatar,
  BarChart,
  Card,
  CountUp,
  cx,
  type DataTableColumn,
  Delta,
  Donut,
  Link,
  ProgressBar,
  Select,
  SelectItem,
  SkeletonBar,
  Sparkline,
  StatTile,
  StatusChip,
  type StatusTone,
  Toolbar,
} from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate } from '../../format.ts';
import { CardGrid, Section } from '../../shared/layout.tsx';
import { INSIGHTS, type InsightsFigure, type InsightsSort, type InsightsTab } from './copy.ts';
import styles from './insights.module.css';
import { type InsightsSearch, insightsHref, pendingFeedback, SORTS } from './model.ts';

const COUNT = new Intl.NumberFormat('en-IN');
const SKELETON_WEEKS = [0, 0, 0, 0, 0, 0, 0, 0] as const;

/** A card or tile that has just loaded rises in (the kit's motion utility); while loading it stands still. */
const rise = (loaded: boolean): { className?: string } => (loaded ? { className: 'motion-rise' } : {});

/** A chart while it loads: the chart itself, hidden, so its box is the loaded one, and a bar where it will be. */
function Ghost({ ready, children }: { ready: boolean; children: ReactNode }): ReactNode {
  if (ready) return children;
  return (
    <div className={styles.ghost}>
      <div className={styles.ghostContent} aria-hidden="true" inert>
        {children}
      </div>
      <div className={styles.ghostBar} aria-hidden="true">
        <SkeletonBar width="100%" />
      </div>
    </div>
  );
}

/** The link that opens the people behind a figure. `label` names it for a screen reader where its words alone repeat. */
export function SeePeople({ figure, search, label, children }: { figure: InsightsFigure; search: InsightsSearch; label?: string; children: ReactNode }): ReactNode {
  return (
    <Link variant="standalone" href={insightsHref(search, { figure, person: undefined })} {...(label === undefined ? {} : { 'aria-label': label })}>
      {children}
    </Link>
  );
}

// --- the filters ------------------------------------------------------------------------------------------------------

interface Option {
  id: string;
  name: string;
}

const ORDERS: readonly Option[] = [
  { id: 'asc', name: INSIGHTS.filters.ascending },
  { id: 'desc', name: INSIGHTS.filters.descending },
];
const SORT_OPTIONS: readonly Option[] = SORTS.map((id) => ({ id, name: INSIGHTS.people.sorts[id] }));

export interface FiltersProps {
  tab: InsightsTab;
  /** The departments to choose from; empty while loading. */
  departments: readonly Option[];
  /** The chosen department, when it is one of `departments`. */
  department: string | undefined;
  sort: InsightsSort | undefined;
  dir: 'asc' | 'desc' | undefined;
  /** What a choice changes; left out by the skeleton, whose controls hold still. */
  onChange?: (change: Partial<InsightsSearch>) => void;
}

/**
 * The row of filters above the figures: the department always (so the row is the same height whatever the answer,
 * and the skeleton draws it before the departments are known), and the sort and its order on the People tab.
 */
export function InsightsFilters({ tab, departments, department, sort, dir, onChange }: FiltersProps): ReactNode {
  const choices: Option[] = [{ id: 'all', name: INSIGHTS.filters.allDepartments }, ...departments];
  const chosen = department !== undefined && departments.some((d) => d.id === department) ? department : 'all';
  return (
    <Toolbar aria-label={INSIGHTS.filters.label}>
      <Select<Option>
        className={cx(styles.filter)}
        label={INSIGHTS.filters.department}
        items={choices}
        value={chosen}
        onChange={(key) => onChange?.({ department: key === null || key === 'all' ? undefined : String(key) })}
      >
        {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
      </Select>
      {tab === 'people' ? (
        <>
          <Select<Option>
            className={cx(styles.filter)}
            label={INSIGHTS.filters.sortBy}
            items={SORT_OPTIONS}
            value={sort ?? 'name'}
            onChange={(key) => onChange?.({ sort: SORTS.find((one) => one === key) ?? undefined })}
          >
            {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
          </Select>
          <Select<Option>
            className={cx(styles.filter)}
            label={INSIGHTS.filters.order}
            items={ORDERS}
            value={dir ?? 'asc'}
            onChange={(key) => onChange?.({ dir: key === 'desc' ? 'desc' : key === 'asc' ? 'asc' : undefined })}
          >
            {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
          </Select>
        </>
      ) : null}
    </Toolbar>
  );
}

// --- needs attention --------------------------------------------------------------------------------------------------

const ATTENTION: readonly { figure: InsightsFigure; label: string; count: (o: WsInsightsOverview) => number }[] = [
  { figure: 'goals_stale', label: INSIGHTS.attention.rows.goals_stale, count: (o) => o.goals.stale },
  { figure: 'goals_awaiting_approval', label: INSIGHTS.attention.rows.goals_awaiting_approval, count: (o) => o.goals.awaitingApproval },
  { figure: 'goals_off_track', label: INSIGHTS.attention.rows.goals_off_track, count: (o) => o.goals.offTrack },
  { figure: 'meetings_none', label: INSIGHTS.attention.rows.meetings_none, count: (o) => o.oneOnOnes.peopleWithNone },
  { figure: 'targets_behind', label: INSIGHTS.attention.rows.targets_behind, count: (o) => o.targets.behind },
  { figure: 'feedback_pending', label: INSIGHTS.attention.rows.feedback_pending, count: (o) => pendingFeedback(o.items) },
];

/** What needs a conversation, first on the page: six lines with a count each, and the people behind a count one press away. */
export function Attention({ overview, search }: { overview: WsInsightsOverview | null; search: InsightsSearch }): ReactNode {
  return (
    <Section title={INSIGHTS.attention.title} note={INSIGHTS.attention.note}>
      <Card padding="sm" {...rise(overview !== null)}>
        <ul className={styles.rows}>
          {ATTENTION.map((line) => {
            const n = overview === null ? null : line.count(overview);
            return (
              <li key={line.figure} className={styles.row}>
                <span className={styles.rowLabel}>{line.label}</span>
                <span className={styles.count}>{n === null ? <SkeletonBar width="100%" /> : <CountUp value={n} />}</span>
                <span className={styles.action}>
                  {n === null ? (
                    <SkeletonBar width="100%" />
                  ) : n === 0 ? (
                    <span className={styles.muted}>{INSIGHTS.attention.none}</span>
                  ) : (
                    <SeePeople figure={line.figure} search={search} label={INSIGHTS.attention.seeLabel(line.label)}>
                      {INSIGHTS.attention.see}
                    </SeePeople>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </Card>
    </Section>
  );
}

// --- the headline figures ---------------------------------------------------------------------------------------------

/** Four tiles, each with its comparison, and the comparison is the link to the people behind it. */
export function Tiles({ overview, search }: { overview: WsInsightsOverview | null; search: InsightsSearch }): ReactNode {
  const loading = overview === null;
  const o = overview;
  const behindGoals = o === null ? 0 : o.goals.active - o.goals.aligned;
  return (
    <CardGrid columns={4} dense>
      <StatTile
        label={INSIGHTS.tiles.goals}
        {...rise(!loading)}
        value={o?.goals.active ?? 0}
        countUp
        unit={INSIGHTS.tiles.goalsUnit}
        loading={loading}
        helper={o === null ? '' : o.goals.active === 0 ? INSIGHTS.tiles.noGoals : <SeePeople figure="goals_stale" search={search}>{INSIGHTS.tiles.stale(o.goals.stale)}</SeePeople>}
      />
      <StatTile
        label={INSIGHTS.tiles.aligned}
        {...rise(!loading)}
        value={o?.goals.alignedPercent ?? 0}
        countUp
        unit="%"
        loading={loading}
        helper={o === null ? '' : o.goals.alignedPercent === null ? INSIGHTS.tiles.noGoals : <SeePeople figure="goals_unaligned" search={search}>{INSIGHTS.tiles.unaligned(behindGoals)}</SeePeople>}
      />
      <StatTile
        label={INSIGHTS.tiles.targets}
        {...rise(!loading)}
        value={o?.targets.averageAchievement ?? 0}
        countUp
        unit="%"
        loading={loading}
        helper={o === null ? '' : o.targets.count === 0 ? INSIGHTS.tiles.noTargets : <SeePeople figure="targets_behind" search={search}>{INSIGHTS.tiles.behind(o.targets.behind, o.targets.count)}</SeePeople>}
      />
      <StatTile
        label={INSIGHTS.tiles.meetings}
        {...rise(!loading)}
        value={o?.oneOnOnes.held ?? 0}
        countUp
        unit={INSIGHTS.tiles.meetingsUnit}
        loading={loading}
        helper={
          o === null ? (
            ''
          ) : o.oneOnOnes.held === 0 && o.oneOnOnes.previousHeld === 0 ? (
            <SeePeople figure="meetings_none" search={search}>{INSIGHTS.tiles.noMeetings}</SeePeople>
          ) : (
            <SeePeople figure="meetings_held" search={search}>
              <Delta value={o.oneOnOnes.held - o.oneOnOnes.previousHeld} period={INSIGHTS.tiles.vsBefore} />
            </SeePeople>
          )
        }
      />
    </CardGrid>
  );
}

// --- the cards --------------------------------------------------------------------------------------------------------

const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0);

/** Goals by status as one stacked bar with its legend, a trend of updates, and a link for each status. */
export function GoalsCard({ overview, search }: { overview: WsInsightsOverview | null; search: InsightsSearch }): ReactNode {
  const g = overview?.goals;
  const weekly = g?.weekly ?? SKELETON_WEEKS;
  return (
    <Card heading={INSIGHTS.goals.title} headingLevel={3} {...rise(overview !== null)}>
      <div className={styles.cardBody}>
        <Ghost ready={g !== undefined}>
          <BarChart
            label={INSIGHTS.goals.chart}
            variant="stacked"
            emptyText={INSIGHTS.goals.empty}
            data={[
              { label: INSIGHTS.goals.statuses.on_track, value: g?.onTrack ?? 0, tone: 'positive' },
              { label: INSIGHTS.goals.statuses.at_risk, value: g?.atRisk ?? 0, tone: 'warning' },
              { label: INSIGHTS.goals.statuses.off_track, value: g?.offTrack ?? 0, tone: 'danger' },
            ]}
          />
        </Ghost>
        <div className={styles.trend}>
          <Ghost ready={g !== undefined}>
            <Sparkline
              values={weekly}
              label={INSIGHTS.goals.trendLabel}
              {...(sum(weekly) === 0 ? { summary: INSIGHTS.goals.trendNone } : {})}
              tone="accent"
            />
          </Ghost>
          <p className={styles.muted}>{INSIGHTS.goals.trend}</p>
        </div>
        <div className={styles.links} aria-label={INSIGHTS.goals.seeLabel} role="group">
          {(['goals_on_track', 'goals_at_risk', 'goals_off_track'] as const).map((figure) => (
            <SeePeople key={figure} figure={figure} search={search}>
              {INSIGHTS.goals.see[figure]}
            </SeePeople>
          ))}
        </div>
      </div>
    </Card>
  );
}

/** One-on-ones: a trend of those held each week, the change against the 30 days before, and who had none. */
export function MeetingsCard({ overview, search }: { overview: WsInsightsOverview | null; search: InsightsSearch }): ReactNode {
  const m = overview?.oneOnOnes;
  const weekly = m?.weekly ?? SKELETON_WEEKS;
  return (
    <Card heading={INSIGHTS.oneOnOnes.title} headingLevel={3} {...rise(overview !== null)}>
      <div className={styles.cardBody}>
        <div className={styles.trend}>
          <Ghost ready={m !== undefined}>
            <Sparkline values={weekly} label={INSIGHTS.oneOnOnes.trendLabel} {...(sum(weekly) === 0 ? { summary: INSIGHTS.oneOnOnes.trendNone } : {})} tone="accent" />
          </Ghost>
          <p className={styles.muted}>{INSIGHTS.oneOnOnes.trend}</p>
        </div>
        <p>{m === undefined ? <SkeletonBar width="60%" /> : INSIGHTS.oneOnOnes.without(m.peopleWithNone)}</p>
        <div className={styles.links}>
          <SeePeople figure="meetings_none" search={search}>
            {INSIGHTS.attention.rows.meetings_none}
          </SeePeople>
          <SeePeople figure="meetings_held" search={search}>
            {INSIGHTS.oneOnOnes.held}
          </SeePeople>
        </div>
      </div>
    </Card>
  );
}

/** Feedback: the share of what was asked that has been answered, in a ring, and the answers still waiting. */
export function FeedbackCard({ overview, search }: { overview: WsInsightsOverview | null; search: InsightsSearch }): ReactNode {
  const f = overview?.feedback;
  const waiting = overview === null ? 0 : pendingFeedback(overview.items);
  return (
    <Card heading={INSIGHTS.feedback.title} headingLevel={3} {...rise(overview !== null)}>
      <div className={styles.cardBody}>
        <div className={styles.ring}>
          <Ghost ready={f !== undefined}>
            <Donut
              label={INSIGHTS.feedback.chart}
              value={f?.responseRate ?? 0}
              valueText={f?.responseRate == null ? '–' : `${f.responseRate}%`}
              caption={INSIGHTS.feedback.caption}
              summary={f === undefined || f.asked === 0 ? INSIGHTS.feedback.none : INSIGHTS.feedback.summary(f.responded, f.asked)}
              tone="accent"
            />
          </Ghost>
          <div className={styles.ringWords}>
            <p>{f === undefined ? <SkeletonBar width="80%" /> : f.asked === 0 ? INSIGHTS.feedback.none : INSIGHTS.feedback.summary(f.responded, f.asked)}</p>
          </div>
        </div>
        <div className={styles.links}>
          {overview === null ? (
            <SkeletonBar width="40%" />
          ) : waiting === 0 ? (
            <span className={styles.muted}>{INSIGHTS.feedback.waiting(0)}</span>
          ) : (
            <SeePeople figure="feedback_pending" search={search}>
              {INSIGHTS.feedback.waiting(waiting)}
            </SeePeople>
          )}
        </div>
      </div>
    </Card>
  );
}

const STAGES: readonly { stage: WsInsightsReviewStage; figure: InsightsFigure; count: (r: WsInsightsOverview['reviews']) => number }[] = [
  { stage: 'awaiting_self', figure: 'review_awaiting_self', count: (r) => r.awaitingSelf },
  { stage: 'awaiting_manager', figure: 'review_awaiting_manager', count: (r) => r.awaitingManager },
  { stage: 'in_calibration', figure: 'review_in_calibration', count: (r) => r.inCalibration },
  { stage: 'published', figure: 'review_published', count: (r) => r.published },
  { stage: 'acknowledged', figure: 'review_acknowledged', count: (r) => r.acknowledged },
];

/** The current cycle: manager reviews in as a ring, and the people at each stage as bars, each a link to who they are. */
export function ReviewsCard({ overview, search }: { overview: WsInsightsOverview | null; search: InsightsSearch }): ReactNode {
  const r = overview?.reviews;
  const cycle = r?.cycle ?? null;
  const total = r?.total ?? 0;
  return (
    <Card
      heading={INSIGHTS.reviews.title}
      headingLevel={3}
      {...rise(overview !== null)}
      description={r === undefined ? <SkeletonBar width="50%" /> : cycle === null ? INSIGHTS.reviews.noCycle : INSIGHTS.reviews.cycle(cycle.name, INSIGHTS.reviews.states[cycle.state] ?? cycle.state)}
    >
      <div className={styles.cardBody}>
        <div className={styles.ring}>
          <Ghost ready={r !== undefined}>
            <Donut
              label={INSIGHTS.reviews.chart}
              value={r?.managerDonePercent ?? 0}
              valueText={r?.managerDonePercent == null ? '–' : `${r.managerDonePercent}%`}
              caption={INSIGHTS.reviews.caption}
              size="sm"
              tone="accent"
            />
          </Ghost>
        </div>
        <ul className={styles.rows}>
          {STAGES.map(({ stage, figure, count }) => {
            const n = r === undefined ? 0 : count(r);
            return (
              <li key={stage} className={styles.stage}>
                {r === undefined ? <SkeletonBar width="50%" /> : n > 0 ? <SeePeople figure={figure} search={search}>{INSIGHTS.reviews.stages[stage]}</SeePeople> : <span className={styles.muted}>{INSIGHTS.reviews.stages[stage]}</span>}
                <ProgressBar
                  label={INSIGHTS.reviews.stages[stage]}
                  hideLabel
                  size="sm"
                  value={total === 0 ? 0 : (n * 100) / total}
                  valueText={INSIGHTS.reviews.share(n, total)}
                  tone={stage === 'published' || stage === 'acknowledged' ? 'positive' : 'accent'}
                />
              </li>
            );
          })}
        </ul>
      </div>
    </Card>
  );
}

/** The whole overview: needs attention first, four figures, then the cards. */
export function OverviewBody({ overview, search }: { overview: WsInsightsOverview | null; search: InsightsSearch }): ReactNode {
  return (
    <div className={styles.stack}>
      <Attention overview={overview} search={search} />
      <Tiles overview={overview} search={search} />
      <CardGrid columns={2}>
        <GoalsCard overview={overview} search={search} />
        <MeetingsCard overview={overview} search={search} />
        <FeedbackCard overview={overview} search={search} />
        <ReviewsCard overview={overview} search={search} />
      </CardGrid>
    </div>
  );
}

// --- the people table -------------------------------------------------------------------------------------------------

/** A person: an avatar beside a name and a line of role. */
export function PersonCell({ person }: { person: WsInsightsPerson['person'] }): ReactNode {
  const role = INSIGHTS.people.role(person.designation, person.department?.name ?? null);
  return (
    <span className={styles.person}>
      <Avatar name={person.displayName} size="sm" />
      <span className={styles.words}>
        <span className={styles.name}>{person.displayName}</span>
        <span className={styles.muted}>{role === '' ? INSIGHTS.people.noRole : role}</span>
      </span>
    </span>
  );
}

/** A review stage's chip tone, the same in the table and the person's drawer. */
export const STAGE_TONE: Record<WsInsightsReviewStage, StatusTone> = {
  awaiting_self: 'neutral',
  awaiting_manager: 'neutral',
  in_calibration: 'info',
  published: 'positive',
  acknowledged: 'positive',
};

const dash = (value: number | null, suffix = ''): string => (value === null ? '–' : `${COUNT.format(value)}${suffix}`);

/** The table's columns. Their widths add up to 100, so loading, loaded and empty bodies keep the same boxes. */
export const PEOPLE_COLUMNS: readonly DataTableColumn<WsInsightsPerson>[] = [
  { id: 'person', header: INSIGHTS.people.columns.person, width: '21%', cell: (row) => <PersonCell person={row.person} /> },
  { id: 'goals', header: INSIGHTS.people.columns.goals, width: '6%', align: 'end', cell: (row) => <span className={styles.numbers}>{COUNT.format(row.goals)}</span> },
  { id: 'updated', header: INSIGHTS.people.columns.updated, width: '9%', align: 'end', cell: (row) => <span className={styles.numbers}>{COUNT.format(row.goals - row.goalsStale)}</span> },
  { id: 'offTrack', header: INSIGHTS.people.columns.offTrack, width: '7%', align: 'end', cell: (row) => <span className={styles.numbers}>{COUNT.format(row.goalsOffTrack)}</span> },
  { id: 'atRisk', header: INSIGHTS.people.columns.atRisk, width: '6%', align: 'end', cell: (row) => <span className={styles.numbers}>{COUNT.format(row.goalsAtRisk)}</span> },
  { id: 'aligned', header: INSIGHTS.people.columns.aligned, width: '8%', align: 'end', cell: (row) => <span className={styles.numbers}>{dash(row.alignedPercent, '%')}</span> },
  { id: 'target', header: INSIGHTS.people.columns.target, width: '9%', align: 'end', cell: (row) => <span className={styles.numbers}>{dash(row.targetAchievement, '%')}</span> },
  {
    id: 'lastOneOnOne',
    header: INSIGHTS.people.columns.lastOneOnOne,
    width: '11%',
    cell: (row) => <span className={styles.numbers}>{row.lastOneOnOneOn === null ? INSIGHTS.people.never : formatDate(row.lastOneOnOneOn, { dense: true })}</span>,
  },
  {
    id: 'feedback',
    header: INSIGHTS.people.columns.feedback,
    width: '10%',
    cell: (row) => (
      <span className={styles.numbers}>
        {COUNT.format(row.feedbackGiven)} / {COUNT.format(row.feedbackReceived)}
      </span>
    ),
  },
  {
    id: 'review',
    header: INSIGHTS.people.columns.review,
    width: '13%',
    cell: (row) => (row.reviewStage === null ? <span className={styles.muted}>{INSIGHTS.people.noReview}</span> : <StatusChip tone={STAGE_TONE[row.reviewStage]}>{INSIGHTS.reviews.stageShort[row.reviewStage]}</StatusChip>),
  },
];

/** The same columns with empty cells, for the skeleton's table. */
export const PEOPLE_COLUMNS_EMPTY: readonly DataTableColumn<WsInsightsPerson>[] = PEOPLE_COLUMNS.map((column) => ({ ...column, cell: () => null }));
