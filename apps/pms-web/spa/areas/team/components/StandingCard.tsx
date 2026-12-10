// "Goals by status": how many of the team's open goals are on track, at risk and off track, one bar for each against all the open goals,
// in the status colours, each with its count. The words say every figure, so colour never carries one alone.
import type { WsTeam } from '@pms/contracts/api';
import { Card, EmptyCard, ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { TEAM } from '../copy.ts';
import styles from './team.module.css';

const S = TEAM.standing;

const ROWS = [
  { id: 'on_track', tone: 'positive' },
  { id: 'at_risk', tone: 'warning' },
  { id: 'off_track', tone: 'danger' },
] as const;

export function StandingCard({ goals }: { goals: WsTeam['goals'] }): ReactNode {
  const counts = { on_track: goals.onTrack, at_risk: goals.atRisk, off_track: goals.offTrack } as const;
  const open = goals.onTrack + goals.atRisk + goals.offTrack;
  if (open === 0) return <EmptyCard className="motion-rise" icon="goal" heading={S.title} info={S.info} message={S.empty} />;
  return (
    <Card as="section" fixed className="motion-rise" padding="sm" icon="goal" heading={S.title} info={S.info} more={{ label: S.more, items: [{ id: 'open', label: S.open, href: '/goals?view=team' }] }}>
      <ul className={styles.standing} aria-label={S.title}>
        {ROWS.map((row) => (
          <li key={row.id}>
            <ProgressBar label={S[row.id]} value={(counts[row.id] * 100) / open} valueText={S.goals(counts[row.id])} tone={row.tone} />
          </li>
        ))}
      </ul>
    </Card>
  );
}
