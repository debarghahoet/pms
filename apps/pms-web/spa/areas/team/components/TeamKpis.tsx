// The four figures of My team, each on a tile of its own: the team's goal progress and target achievement (coloured by how far the quarter has
// gone, as Home's are), the 1:1s held, and the reviews done "x of y" in the running cycle (or, with none running, the feedback given). Each
// carries its change against the quarter before and one line of context, and opens the records it counts.
import type { WsTeam } from '@pms/contracts/api';
import { KpiStrip } from '@pms/ui';
import type { ReactNode } from 'react';
import { averageTone, countTone, elapsedPercent } from '../../../shared/status/kpiTone.ts';
import { Kpi } from '../../_kit/Kpi.tsx';
import { periodState } from '../../../shared/period.ts';
import { TEAM } from '../copy.ts';
import { trendOf } from '../model.ts';

const K = TEAM.kpi;
const NO_FIGURE = '—';

export function TeamKpis({ data }: { data: WsTeam }): ReactNode {
  const { goals, targets, oneOnOnes, reviews, period } = data;
  const elapsed = elapsedPercent(period.from, period.to, data.today);
  // an average over no goals (or targets) is not a zero: a dash, no unit, no colour, and the line says why (ui-standards 4)
  const noGoals = goals.total === 0 || goals.averageProgress === null;
  const noTargets = targets.total === 0 || targets.averageAchievement === null;
  const trend = trendOf(data.series.values);
  const state = periodState(period.key, data.periods.current);
  const name = TEAM.period.name(period.key);
  return (
    <KpiStrip>
      <Kpi
        label={K.progress}
        info={K.info.progress(state, name)}
        value={noGoals ? NO_FIGURE : goals.averageProgress}
        tone={noGoals ? undefined : averageTone(goals.averageProgress, elapsed)}
        {...(noGoals ? {} : { unit: '%' })}
        trend={trend.length >= 2 && !noGoals ? trend : undefined}
        trendLabel={`${K.progress}, by week`}
        href="/goals?view=team"
        linkText={K.viewGoals}
        {...(noGoals ? { helper: K.noGoals(state, name) } : goals.previousTotal === 0 || goals.progressChange === null ? { helper: TEAM.period.noGoalsBefore } : { delta: { value: goals.progressChange, unit: TEAM.period.pts(goals.progressChange), period: TEAM.period.vs } })}
      />
      <Kpi
        label={K.achievement}
        info={K.info.achievement}
        value={noTargets ? NO_FIGURE : targets.averageAchievement}
        tone={noTargets ? undefined : averageTone(targets.averageAchievement, elapsed)}
        {...(noTargets ? {} : { unit: '%' })}
        href="/targets?view=team"
        linkText={K.viewTargets}
        {...(noTargets ? { helper: K.noTargets(state, name) } : targets.previousTotal === 0 || targets.achievementChange === null ? { helper: TEAM.period.noTargetsBefore } : { delta: { value: targets.achievementChange, unit: TEAM.period.pts(targets.achievementChange), period: TEAM.period.vs } })}
      />
      <Kpi
        label={K.held}
        info={K.info.held(state, name)}
        value={oneOnOnes.held}
        tone={countTone('neutral', oneOnOnes.held)}
        href="/one-on-ones"
        linkText={K.viewHeld}
        delta={{ value: oneOnOnes.held - oneOnOnes.previousHeld, period: TEAM.period.vs }}
      />
      {reviews !== null ? (
        <Kpi
          label={K.reviews}
          info={K.info.reviews(state, name)}
          value={reviews.done}
          {...(reviews.total > 0 ? { unit: K.of(reviews.total) } : {})}
          helper={K.cycle(reviews.cycleName)}
          href="/reviews?tab=team"
          linkText={K.viewReviews}
        />
      ) : (
        <Kpi label={K.feedbackGiven} info={K.info.feedbackGiven(state, name)} value={data.feedbackGiven} helper={K.gaveIn(state, name)} href="/feedback" linkText={K.viewFeedback} />
      )}
    </KpiStrip>
  );
}
