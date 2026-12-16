// "Goals by status": how many of the team's goals in the quarter are on track, at risk and off track, as the bar list Insights shows too
// (one component, the same props), each bar in its status colour. The words say every figure, so colour never carries one alone.
import type { WsTeam } from '@pms/contracts/api';
import { Card, EmptyCard } from '@pms/ui';
import type { ReactNode } from 'react';
import { GoalStatusBars } from '../../../shared/status/GoalStatusBars.tsx';
import { TEAM } from '../copy.ts';

const S = TEAM.standing;

export function StandingCard({ goals, empty, info }: { goals: WsTeam['goals']; empty: string; info: string }): ReactNode {
  const counted = goals.onTrack + goals.atRisk + goals.offTrack;
  if (counted === 0) return <EmptyCard kind="bar" icon="goal" heading={S.title} info={info} message={empty} />;
  return (
    <Card as="section" fixed icon="goal" heading={S.title} info={info} more={{ label: S.more, items: [{ id: 'open', label: S.open, href: '/goals?view=team' }] }}>
      <GoalStatusBars label={S.title} labels={S} counts={goals} />
    </Card>
  );
}
