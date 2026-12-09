// "Your goals": a ring and a stacked bar for where goals stand, the ones to look at first, and the drafts. One topic.
import type { WsHome } from '@pms/contracts/api';
import { BarChart, Card, Delta, Donut, EmptyState, ProgressBar, StatusChip, type StatusTone, Link } from '@pms/ui';
import type { ReactNode } from 'react';
import { viewOnlyProps } from '../../../../shared/viewAs/index.ts';
import { HOME_PAGE } from '../../copy.ts';
import { NavButton } from '../NavButton.tsx';
import { SubHeading } from '../SubHeading.tsx';
import styles from './cards.module.css';
import { Meta, MiniList, MiniRow, SeeAll } from './parts.tsx';

const H = HOME_PAGE;

const STATUS_TONE = { on_track: 'positive', at_risk: 'warning', off_track: 'danger' } as const satisfies Record<string, StatusTone>;
const STATUS_ICON = { on_track: 'check', at_risk: 'triangle', off_track: 'cross' } as const;
const BAR_TONE = { on_track: 'accent', at_risk: 'warning', off_track: 'danger' } as const;

export interface GoalsCardProps {
  data: WsHome['goals'];
  period: WsHome['period']['key'];
  viewOnly: boolean;
}

export function GoalsCard({ data: goals, period, viewOnly }: GoalsCardProps): ReactNode {
  const empty = goals.total === 0 && goals.drafts.total === 0;
  return (
    <Card as="section" className="motion-rise" heading={H.goals.title} actions={<SeeAll href="/goals?view=mine">{H.goals.all}</SeeAll>}>
      {empty ? (
        <EmptyState
          size="compact"
          title={H.goals.empty.title}
          action={
            <NavButton href="/goals?new=individual" {...viewOnlyProps(viewOnly)}>
              {H.goals.empty.action}
            </NavButton>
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
              valueText={goals.averageProgress === null ? H.noValue : H.percent(goals.averageProgress)}
              caption={H.goals.ringCaption(goals.total)}
            />
            <BarChart
              variant="stacked"
              label={H.goals.chartLabel}
              emptyText={H.goals.empty.title}
              // only the statuses that have a goal: a legend of four rows, three of them zero, is height for nothing
              data={([
                { label: H.goals.status.on_track, value: goals.onTrack, tone: 'positive' },
                { label: H.goals.status.at_risk, value: goals.atRisk, tone: 'warning' },
                { label: H.goals.status.off_track, value: goals.offTrack, tone: 'danger' },
                { label: H.goals.status.closed, value: goals.closed, tone: 'neutral' },
              ] as const).filter((part) => part.value > 0)}
              summary={H.goals.chartSummary(goals)}
            />
          </div>
          <p className={styles.summary}>
            <span>{H.goals.count(goals.total)}</span>
            <Delta value={goals.total - goals.previousTotal} unit={H.goals.unit} period={H.period.vs[period]} goodDirection="none" />
          </p>
          {goals.top.length === 0 ? null : (
            <>
              <SubHeading>{H.goals.topTitle}</SubHeading>
              <MiniList>
                {goals.top.slice(0, 2).map((goal) => (
                  <MiniRow
                    key={goal.id}
                    href={`/goals?objective=${goal.id}`}
                    title={goal.title}
                    chip={
                      <StatusChip tone={goal.closed ? 'neutral' : STATUS_TONE[goal.status]} icon={goal.closed ? 'check-circle' : STATUS_ICON[goal.status]}>
                        {goal.closed ? H.goals.status.closed : H.goals.status[goal.status]}
                      </StatusChip>
                    }
                  >
                    <ProgressBar label={goal.title} hideLabel size="sm" value={goal.progress} tone={goal.closed ? 'neutral' : BAR_TONE[goal.status]} />
                    <Meta>{H.goals.keyResults(goal.keyResults)}</Meta>
                  </MiniRow>
                ))}
              </MiniList>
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
