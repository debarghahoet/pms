// "Goals by status": how many of the team's open goals are on track, at risk and off track, as the bar list Insights shows too
// (one component, the same props), each bar in its status colour. The words say every figure, so colour never carries one alone.
import type { WsTeam } from '@pms/contracts/api';
import { Card, EmptyCard } from '@pms/ui';
import type { ReactNode } from 'react';
import { GoalStatusBars } from '../../../shared/status/GoalStatusBars.tsx';
import { TEAM } from '../copy.ts';

const S = TEAM.standing;

export function StandingCard({ goals }: { goals: WsTeam['goals'] }): ReactNode {
  const open = goals.onTrack + goals.atRisk + goals.offTrack;
  if (open === 0) return <EmptyCard className="motion-rise" icon="goal" heading={S.title} info={S.info} message={S.empty} />;
  return (
    <Card as="section" fixed className="motion-rise" icon="goal" heading={S.title} info={S.info} more={{ label: S.more, items: [{ id: 'open', label: S.open, href: '/goals?view=team' }] }}>
      <GoalStatusBars label={S.title} labels={S} counts={goals} />
    </Card>
  );
}
