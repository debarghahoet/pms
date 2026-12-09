// Home's cards: goals, targets, one-on-ones, the review, 360 feedback, and the manager's and admin's blocks. Each one
// topic (rule 4), each with the empty state of its own and a link to everything behind its numbers (rule 11). The
// page's lazy chunk. Numbers are whole and in en-IN; dates go through spa/format.ts.
import type { WsHome } from '@pms/contracts/api';
import { Avatar, BarChart, Button, Card, cx, Delta, Donut, EmptyState, Link, ProgressBar, StatusChip, type StatusTone, SummaryList } from '@pms/ui';
import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { viewOnlyProps } from '../../shared/viewAs/index.ts';
import { HOME_PAGE } from './copy.ts';
import styles from './home.module.css';
import { whenText } from './model.ts';
import { Count } from './parts.tsx';

const H = HOME_PAGE;
const number = new Intl.NumberFormat('en-IN');

export interface CardProps<T> {
  data: T;
  period: WsHome['period']['key'];
  today: string;
  viewOnly: boolean;
}

const GOAL_STATUS_TONE = { on_track: 'positive', at_risk: 'warning', off_track: 'danger' } as const satisfies Record<string, StatusTone>;
const GOAL_STATUS_ICON = { on_track: 'check', at_risk: 'triangle', off_track: 'cross' } as const;
const PACE_TONE = { ahead: 'positive', on_pace: 'info', behind: 'warning' } as const satisfies Record<string, StatusTone>;

/** A card's link to everything behind it: at the heading's end. */
const seeAll = (href: string, text: string): ReactNode => (
  <Link variant="standalone" goTo href={href}>
    {text}
  </Link>
);

// ---- goals ---------------------------------------------------------------------------------------------------------

export function GoalsCard({ data: goals, period, viewOnly }: CardProps<WsHome['goals']>): ReactNode {
  const navigate = useNavigate();
  const empty = goals.total === 0 && goals.drafts.total === 0;
  return (
    <Card as="section" className="motion-rise" heading={H.goals.title} actions={seeAll('/goals?view=mine', H.goals.all)}>
      {empty ? (
        <EmptyState
          title={H.goals.empty.title}
          action={
            <Button {...viewOnlyProps(viewOnly)} onPress={() => void navigate({ href: '/goals?new=individual' })}>
              {H.goals.empty.action}
            </Button>
          }
        >
          {H.goals.empty.body}
        </EmptyState>
      ) : (
        <div className={styles.cardBody}>
          <div className={styles.viz}>
            <Donut
              size="sm"
              value={goals.averageProgress ?? 0}
              label={H.goals.ringLabel}
              valueText={goals.averageProgress === null ? '–' : `${goals.averageProgress}%`}
              caption={H.goals.ringCaption(goals.total)}
            />
            <BarChart
              variant="stacked"
              label={H.goals.chartLabel}
              emptyText={H.goals.empty.title}
              data={[
                { label: H.goals.status.on_track, value: goals.onTrack, tone: 'positive' },
                { label: H.goals.status.at_risk, value: goals.atRisk, tone: 'warning' },
                { label: H.goals.status.off_track, value: goals.offTrack, tone: 'danger' },
                { label: H.goals.status.closed, value: goals.closed, tone: 'neutral' },
              ]}
              summary={H.goals.chartSummary(goals)}
            />
          </div>
          <p className={styles.summary}>
            <span>{H.goals.count(goals.total)}</span>
            <Delta value={goals.total - goals.previousTotal} unit={H.goals.unit} period={H.period.vs[period]} goodDirection="none" />
          </p>
          {goals.top.length === 0 ? null : (
            <>
              <p className={styles.subtitle}>{H.goals.topTitle}</p>
              <ul className={styles.mini} role="list">
                {goals.top.map((goal) => (
                  <li key={goal.id} className={styles.miniRow}>
                    <div className={styles.miniHead}>
                      <Link variant="standalone" href={`/goals?objective=${goal.id}`} className={cx(styles.miniLink)}>
                        {goal.title}
                      </Link>
                      <StatusChip tone={goal.closed ? 'neutral' : GOAL_STATUS_TONE[goal.status]} icon={goal.closed ? 'check-circle' : GOAL_STATUS_ICON[goal.status]}>
                        {goal.closed ? H.goals.status.closed : H.goals.status[goal.status]}
                      </StatusChip>
                    </div>
                    <ProgressBar label={goal.title} hideLabel size="sm" value={goal.progress} tone={goal.closed ? 'neutral' : goal.status === 'on_track' ? 'accent' : goal.status === 'at_risk' ? 'warning' : 'danger'} />
                    <p className={styles.meta}>{H.goals.keyResults(goal.keyResults)}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
          {goals.drafts.total === 0 ? null : (
            <p className={styles.summary}>
              <Link variant="standalone" goTo href="/goals?view=drafts">
                {H.goals.drafts(goals.drafts.total, goals.drafts.returned)}
              </Link>
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

// ---- targets -------------------------------------------------------------------------------------------------------

export function TargetsCard({ data: targets, period }: CardProps<WsHome['targets']>): ReactNode {
  const navigate = useNavigate();
  return (
    <Card as="section" className="motion-rise" heading={H.targets.title} actions={seeAll('/targets', H.targets.all)}>
      {targets.total === 0 ? (
        <EmptyState
          title={H.targets.empty.title}
          action={<Button onPress={() => void navigate({ href: '/targets' })}>{H.targets.empty.action}</Button>}
        >
          {H.targets.empty.body}
        </EmptyState>
      ) : (
        <div className={styles.cardBody}>
          <ProgressBar
            label={H.tiles.achievement}
            value={targets.averageAchievement ?? 0}
            tone={targets.behind > 0 ? 'warning' : 'accent'}
          />
          <p className={styles.summary}>
            <span>{H.targets.count(targets.total)}</span>
            {targets.achievementChange === null ? (
              <span className={styles.meta}>{H.period.noEarlier}</span>
            ) : (
              <Delta value={targets.achievementChange} unit={H.period.points} period={H.period.vs[period]} />
            )}
          </p>
          <ul className={styles.mini} role="list">
            {targets.top.map((target) => (
              <li key={target.id} className={styles.miniRow}>
                <div className={styles.miniHead}>
                  <Link variant="standalone" href={`/targets?target=${target.id}`} className={cx(styles.miniLink)}>
                    {target.metricName}
                  </Link>
                  <StatusChip tone={target.pace === null ? 'neutral' : PACE_TONE[target.pace]} icon={target.pace === 'behind' ? 'triangle' : target.pace === null ? 'dash' : 'check'}>
                    {target.pace === null ? H.targets.pace.notStarted : H.targets.pace[target.pace]}
                  </StatusChip>
                </div>
                <ProgressBar
                  label={target.metricName}
                  hideLabel
                  size="sm"
                  value={Math.min(100, target.achievement)}
                  valueText={H.targets.achieved(target.achievement)}
                  tone={target.pace === 'behind' ? 'warning' : 'accent'}
                />
                <p className={styles.meta}>{target.periodLabel}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

// ---- one-on-ones ---------------------------------------------------------------------------------------------------

export function OneOnOnesCard({ data: meetings, period, today, viewOnly }: CardProps<WsHome['oneOnOnes']>): ReactNode {
  const navigate = useNavigate();
  const empty = meetings.upcoming.length === 0 && meetings.held === 0 && meetings.previousHeld === 0 && meetings.openActions === 0;
  return (
    <Card as="section" className="motion-rise" heading={H.oneOnOnes.title} actions={seeAll('/one-on-ones', H.oneOnOnes.all)}>
      {empty ? (
        <EmptyState
          title={H.oneOnOnes.empty.title}
          action={
            <Button {...viewOnlyProps(viewOnly)} onPress={() => void navigate({ href: '/one-on-ones?schedule=new' })}>
              {H.oneOnOnes.empty.action}
            </Button>
          }
        >
          {H.oneOnOnes.empty.body}
        </EmptyState>
      ) : (
        <div className={styles.cardBody}>
          <p className={styles.subtitle}>{H.oneOnOnes.upNext}</p>
          <ul className={styles.mini} role="list">
            {meetings.upcoming.map((meeting) => (
              <li key={meeting.id} className={styles.miniRow}>
                <div className={styles.person}>
                  <Avatar name={meeting.with.displayName} />
                  <div className={styles.personWords}>
                    <Link variant="standalone" href={`/one-on-ones/meetings/${meeting.id}`} className={cx(styles.miniLink)}>
                      {H.oneOnOnes.with(meeting.with.displayName)}
                    </Link>
                    <p className={styles.meta}>{whenText(meeting.scheduledOn, today, meeting.startTime)}</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className={styles.facts}>
            <p className={styles.summary}>
              <span>
                <Count value={meetings.held} /> {H.oneOnOnes.heldWord(meetings.held)}
              </span>
              <Delta value={meetings.held - meetings.previousHeld} period={H.period.vs[period]} />
            </p>
            <p className={styles.summary}>
              <Link variant="standalone" href="/one-on-ones?tab=actions">
                {H.oneOnOnes.actions(meetings.openActions)}
              </Link>
              {meetings.overdueActions > 0 ? <StatusChip tone="danger" icon="triangle">{H.oneOnOnes.overdue(meetings.overdueActions)}</StatusChip> : null}
            </p>
          </div>
        </div>
      )}
    </Card>
  );
}

// ---- the review ----------------------------------------------------------------------------------------------------

export function ReviewCard({ data: review, isAdmin, viewOnly, today }: { data: WsHome['review']; isAdmin: boolean; viewOnly: boolean; today: string }): ReactNode {
  const navigate = useNavigate();
  return (
    <Card as="section" className="motion-rise" heading={H.review.title} actions={seeAll('/reviews', H.review.open)}>
      {review === null ? (
        <EmptyState
          title={H.review.empty.title}
          action={
            isAdmin ? (
              <Button {...viewOnlyProps(viewOnly)} onPress={() => void navigate({ href: '/reviews?tab=cycles&new=1' })}>
                {H.review.empty.adminAction}
              </Button>
            ) : (
              <Button onPress={() => void navigate({ href: '/reviews' })}>{H.review.empty.action}</Button>
            )
          }
        >
          {isAdmin ? H.review.empty.adminBody : H.review.empty.body}
        </EmptyState>
      ) : (
        <div className={styles.cardBody}>
          <div className={styles.miniHead}>
            <Link variant="standalone" href={`/reviews/${review.reviewId}`} className={cx(styles.miniLink)}>
              {review.cycleName}
            </Link>
            <StatusChip tone={review.next === 'acknowledge' ? 'info' : 'neutral'}>{H.review.stage[review.cycleState]}</StatusChip>
          </div>
          <p>{H.review.next[review.next]}</p>
          {review.next === 'write_self' && review.selfDueOn !== null ? <p className={styles.meta}>{H.review.due(whenText(review.selfDueOn, today, null))}</p> : null}
          {review.grade === null ? null : (
            <SummaryList items={[{ term: H.review.grade, value: review.grade }]} />
          )}
        </div>
      )}
    </Card>
  );
}

// ---- the manager's block -------------------------------------------------------------------------------------------

export function TeamCard({ data: team }: CardProps<NonNullable<WsHome['team']>>): ReactNode {
  return (
    <Card as="section" className="motion-rise" heading={H.team.title} description={H.team.note} actions={seeAll('/insights', H.team.insights)}>
      <div className={styles.cardBody}>
        <SummaryList
          variant="rows"
          items={[
            { term: H.team.reports, value: number.format(team.reports) },
            { term: H.team.progress, value: team.averageProgress === null ? H.team.emptyAvg : `${team.averageProgress}%` },
            { term: H.team.atRisk, value: <Link variant="standalone" href="/goals?view=team">{number.format(team.goalsAtRisk)}</Link> },
            { term: H.team.behind, value: <Link variant="standalone" href="/targets?view=team&pace=behind">{number.format(team.targetsBehind)}</Link> },
            { term: H.team.approvals, value: <Link variant="standalone" href="/goals?view=team">{number.format(team.approvalsWaiting)}</Link> },
            { term: H.team.assessments, value: <Link variant="standalone" href="/reviews?tab=team">{number.format(team.assessmentsWaiting)}</Link> },
          ]}
        />
        <p className={styles.subtitle}>{H.team.lookFirst}</p>
        <ul className={styles.mini} role="list">
          {team.people.map((entry) => (
            <li key={entry.person.id} className={styles.miniRow}>
              <div className={styles.person}>
                <Avatar name={entry.person.displayName} />
                <div className={styles.personWords}>
                  <div className={styles.miniHead}>
                    <Link variant="standalone" href={`/people?person=${entry.person.id}`} className={cx(styles.miniLink)}>
                      {entry.person.displayName}
                    </Link>
                    {entry.targetsBehind > 0 ? <StatusChip tone="warning" icon="triangle">{H.team.behindChip(entry.targetsBehind)}</StatusChip> : null}
                  </div>
                  {entry.averageProgress === null ? (
                    <p className={styles.meta}>{H.team.noGoals}</p>
                  ) : (
                    <ProgressBar label={entry.person.displayName} hideLabel size="sm" value={entry.averageProgress} />
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

// ---- the admin's block ---------------------------------------------------------------------------------------------

export function SetupCard({ data: setup }: { data: NonNullable<WsHome['setup']> }): ReactNode {
  return (
    <Card as="section" className="motion-rise" heading={H.setup.title} description={H.setup.note} actions={seeAll('/people?view=admin', H.setup.managePeople)}>
      <SummaryList
        variant="rows"
        items={[
          { term: H.setup.people, value: <Link variant="standalone" href="/people?view=admin">{number.format(setup.people)}</Link> },
          { term: H.setup.departments, value: <Link variant="standalone" href="/people?view=departments">{number.format(setup.departments)}</Link> },
          { term: H.setup.companyGoals, value: <Link variant="standalone" href="/goals?view=company">{number.format(setup.companyGoals)}</Link> },
          { term: H.setup.cycle, value: <Link variant="standalone" href="/reviews?tab=cycles">{setup.reviewCycleActive ? H.setup.cycleActive : setup.reviewCycleStarted ? H.setup.cycleStarted : H.setup.cycleNone}</Link> },
          { term: H.setup.invitations, value: setup.canInvite ? H.setup.canInvite : H.setup.cannotInvite },
        ]}
      />
    </Card>
  );
}
