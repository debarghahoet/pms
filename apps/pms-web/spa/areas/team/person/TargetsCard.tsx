// "Targets": the person's targets in the quarter as a table, those behind pace first. The achievement is one bar with a tick where the pace
// says it should be by now, its figure beside it; the pace is said in a chip, so colour never carries it alone. Each row opens the target in
// the Targets area's own drawer.
import type { WsTeamPerson } from '@pms/contracts/api';
import { Card, DataTable, EmptyCard, type ProgressTone, ProgressBar } from '@pms/ui';
import type { ReactNode } from 'react';
import { StateChip } from '../../../shared/status/StateChip.tsx';
import { TARGET_COLUMNS } from '../columns.ts';
import { PERSON } from '../copy.ts';
import { paceText } from '../model.ts';
import styles from '../components/team.module.css';

type TargetRow = WsTeamPerson['targets']['items'][number];

const C = PERSON.cards.targets;

/** The bar's colour from the pace: the chip's family, and neutral before the period starts. */
const toneOf = (pace: TargetRow['pace']): ProgressTone => (pace === 'behind' ? 'warning' : pace === null ? 'neutral' : 'positive');

export function TargetsCard({ targets, empty, caption }: { targets: WsTeamPerson['targets']; empty: string; caption: string }): ReactNode {
  if (targets.items.length === 0) return <EmptyCard kind="table" columns={TARGET_COLUMNS} icon="target" heading={C.title} message={empty} />;
  const cells: Record<string, (t: TargetRow) => ReactNode> = {
    target: (t) => t.metricName,
    pace: (t) => <StateChip kind="targetPace" state={t.pace ?? 'not_started'}>{paceText(t.pace)}</StateChip>,
    achievement: (t) => (
      <div className={styles.meter}>
        <ProgressBar label={C.achievementName(t.metricName, `${t.achievement}%`)} hideLabel value={Math.min(100, t.achievement)} valueText={`${t.achievement}%`} size="sm" tone={toneOf(t.pace)} tick={t.elapsedPercent} />
      </div>
    ),
  };
  return (
    <Card as="section" fixed padding="sm" icon="target" heading={C.title} more={{ label: C.more, items: [{ id: 'open', label: C.open, href: '/targets?view=team' }] }}>
      <DataTable<TargetRow>
        caption={caption}
        flush
        truncate
        columns={TARGET_COLUMNS.map((column) => ({ ...column, cell: cells[column.id] ?? (() => null) }))}
        rows={targets.items}
        rowKey={(t) => t.id}
        rowHref={(t) => `/targets?view=team&target=${t.id}`}
      />
    </Card>
  );
}
