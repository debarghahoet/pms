// The person page's four figures: their goal progress and target achievement (coloured by how far the quarter has gone, as Home's are), the
// 1:1s they held and the feedback they received (counts only), each with its change against the quarter before and a way to the records.
import type { WsTeamPerson } from '@pms/contracts/api';
import { KpiStrip } from '@pms/ui';
import type { ReactNode } from 'react';
import { averageTone, countTone, elapsedPercent } from '../../../shared/status/kpiTone.ts';
import { Kpi } from '../../_kit/Kpi.tsx';
import { periodState } from '../../../shared/period.ts';
import { PERSON, TEAM } from '../copy.ts';

const K = PERSON.kpi;
const NO_FIGURE = '—';

export function PersonKpis({ data }: { data: WsTeamPerson }): ReactNode {
  const { goals, targets, oneOnOnes, feedback, period } = data;
  const elapsed = elapsedPercent(period.from, period.to, data.today);
  const noGoals = goals.total === 0 || goals.averageProgress === null;
  const noTargets = targets.total === 0 || targets.averageAchievement === null;
  const vs = TEAM.period.vs;
  const state = periodState(period.key, data.periods.current);
  const name = TEAM.period.name(period.key);
  return (
    <KpiStrip>
      <Kpi
        label={K.progress}
        value={noGoals ? NO_FIGURE : goals.averageProgress}
        tone={noGoals ? undefined : averageTone(goals.averageProgress, elapsed)}
        {...(noGoals ? {} : { unit: '%' })}
        href="/goals?view=team"
        linkText={K.viewGoals}
        {...(noGoals ? { helper: K.noGoals(state, name) } : goals.previousTotal === 0 || goals.progressChange === null ? { helper: TEAM.period.noGoalsBefore } : { delta: { value: goals.progressChange, unit: TEAM.period.pts(goals.progressChange), period: vs } })}
      />
      <Kpi
        label={K.achievement}
        info={K.achievementInfo}
        value={noTargets ? NO_FIGURE : targets.averageAchievement}
        tone={noTargets ? undefined : averageTone(targets.averageAchievement, elapsed)}
        {...(noTargets ? {} : { unit: '%' })}
        href="/targets?view=team"
        linkText={K.viewTargets}
        {...(noTargets ? { helper: K.noTargets(state, name) } : targets.previousTotal === 0 || targets.achievementChange === null ? { helper: TEAM.period.noTargetsBefore } : { delta: { value: targets.achievementChange, unit: TEAM.period.pts(targets.achievementChange), period: vs } })}
      />
      <Kpi label={K.held} value={oneOnOnes.held} tone={countTone('neutral', oneOnOnes.held)} delta={{ value: oneOnOnes.held - oneOnOnes.previousHeld, period: vs }} />
      <Kpi label={K.feedback} value={feedback.received} tone={countTone('neutral', feedback.received)} delta={{ value: feedback.received - feedback.previousReceived, period: vs }} />
    </KpiStrip>
  );
}
