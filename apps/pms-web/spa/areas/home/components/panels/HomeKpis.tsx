// The four figures of Home, each on a card of its own with its small chart: goal progress and target achievement (a line over
// the last weeks), one-on-ones held and feedback received (columns by month). Each carries its change against the window
// before and one line of context (UX rule 7), and opens the records it counts (rule 11).
import type { WsHome } from '@pms/contracts/api';
import { KpiStrip } from '@pms/ui';
import type { ReactNode } from 'react';
import { averageTone, countTone, elapsedPercent } from '../../../../shared/status/kpiTone.ts';
import { Kpi } from '../../../_kit/Kpi.tsx';
import { periodState } from '../../../../shared/period.ts';
import { HOME_PAGE } from '../../copy.ts';

const H = HOME_PAGE;

export interface HomeKpisProps {
  data: WsHome;
}

export function HomeKpis({ data }: HomeKpisProps): ReactNode {
  const { goals, targets, oneOnOnes, feedback, period } = data;
  const vs = H.period.vs;
  const state = periodState(period.key, data.periods.current);
  const name = H.period.name(period.key);
  const elapsed = elapsedPercent(period.from, period.to, data.today);
  // an average over no goals (or targets) is not a zero: a dash, no unit, no colour, and the line says why (ui-standards 4)
  const noGoals = goals.total === 0 || goals.averageProgress === null;
  const noTargets = targets.total === 0 || targets.averageAchievement === null;
  return (
    <KpiStrip>
      <Kpi
        label={H.kpis.progress}
        info={H.kpis.progressInfo}
        value={noGoals ? HOME_PAGE.noFigure : goals.averageProgress}
        tone={noGoals ? undefined : averageTone(goals.averageProgress, elapsed)}
        {...(noGoals ? {} : { unit: H.tiles.percent })}
        trend={goals.trend.length >= 2 ? goals.trend : undefined}
        trendLabel={H.tiles.sparkline(H.kpis.progress)}
        href="/goals?view=mine"
        linkText={H.tiles.viewGoals}
        {...(noGoals ? { helper: H.kpis.noGoals(state, name) } : goals.previousTotal === 0 || goals.progressChange === null ? { helper: H.period.noGoalsBefore } : { delta: { value: goals.progressChange, unit: H.period.pts(goals.progressChange), period: vs } })}
      />
      <Kpi
        label={H.kpis.achievement}
        info={H.kpis.achievementInfo}
        value={noTargets ? HOME_PAGE.noFigure : targets.averageAchievement}
        tone={noTargets ? undefined : averageTone(targets.averageAchievement, elapsed)}
        {...(noTargets ? {} : { unit: H.tiles.percent })}
        trend={targets.trend.length >= 2 ? targets.trend : undefined}
        trendLabel={H.tiles.sparkline(H.kpis.achievement)}
        href="/targets"
        linkText={H.tiles.viewTargets}
        {...(noTargets ? { helper: H.kpis.noTargets(state, name) } : targets.previousTotal === 0 || targets.achievementChange === null ? { helper: H.period.noTargetsBefore } : { delta: { value: targets.achievementChange, unit: H.period.pts(targets.achievementChange), period: vs } })}
      />
      <Kpi
        label={H.kpis.held}
        value={oneOnOnes.held}
        tone={countTone('neutral', oneOnOnes.held)}
        columns={oneOnOnes.heldByMonth.map((m) => m.count)}
        trendLabel={H.kpis.byMonth(H.kpis.held)}
        href="/one-on-ones"
        linkText={H.kpis.viewHeld}
        delta={{ value: oneOnOnes.held - oneOnOnes.previousHeld, period: vs }}
      />
      <Kpi
        label={H.kpis.feedback}
        value={feedback.received}
        tone={countTone('neutral', feedback.received)}
        columns={feedback.receivedByMonth.map((m) => m.count)}
        trendLabel={H.kpis.byMonth(H.kpis.feedback)}
        href="/feedback"
        linkText={H.feedback.viewReceived}
        delta={{ value: feedback.received - feedback.previousReceived, period: vs }}
      />
    </KpiStrip>
  );
}
