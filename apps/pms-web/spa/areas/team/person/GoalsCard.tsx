// "Goals": the person's goals in the quarter as a table, a status and a progress bar each, the most behind first. Each row opens the goal in
// the Goals area's own drawer (`/goals?objective=`), so there is one place a goal is read.
import type { WsTeamPerson } from '@pms/contracts/api';
import { Card, DataTable, EmptyCard, ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { StateChip } from '../../../shared/status/StateChip.tsx';
import { GOAL_COLUMNS } from '../columns.ts';
import { PERSON, TEAM } from '../copy.ts';
import styles from '../components/team.module.css';

type GoalRow = WsTeamPerson['goals']['items'][number];

const C = PERSON.cards.goals;

/** The progress status's words (the goals area's own). */
const STATUS = { on_track: 'On track', at_risk: 'At risk', off_track: 'Off track' } as const;

/** A goal's status as its chip: Closed once it is, else how it is going. */
function statusChip(g: GoalRow): ReactNode {
  if (g.closed) {
    return (
      <StateChip kind="goalState" state="closed">
        {C.closed}
      </StateChip>
    );
  }
  return (
    <StateChip kind="progress" state={g.status}>
      {STATUS[g.status]}
    </StateChip>
  );
}

export function GoalsCard({ goals, empty, caption }: { goals: WsTeamPerson['goals']; empty: string; caption: string }): ReactNode {
  if (goals.items.length === 0) return <EmptyCard kind="table" columns={GOAL_COLUMNS} icon="goal" heading={C.title} message={empty} />;
  const cells: Record<string, (g: GoalRow) => ReactNode> = {
    goal: (g) => g.title,
    status: statusChip,
    progress: (g) => (
      <div className={styles.meter}>
        <ProgressBar label={`${g.title}: ${TEAM.kpi.progress}`} hideLabel value={g.progress} valueText={`${g.progress}%`} size="sm" />
      </div>
    ),
  };
  return (
    <Card as="section" fixed padding="sm" icon="goal" heading={C.title} more={{ label: C.more, items: [{ id: 'open', label: C.open, href: '/goals?view=team' }] }}>
      <DataTable<GoalRow>
        caption={caption}
        flush
        truncate
        columns={GOAL_COLUMNS.map((column) => ({ ...column, cell: cells[column.id] ?? (() => null) }))}
        rows={goals.items}
        rowKey={(g) => g.id}
        rowHref={(g) => `/goals?view=team&objective=${g.id}`}
      />
    </Card>
  );
}
