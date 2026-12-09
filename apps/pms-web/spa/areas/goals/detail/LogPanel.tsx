// The Change log tab: every edit, approval and progress update on the goal, as a history.
import { Timeline, type TimelineEntry } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDateTime } from '../../../format.ts';
import { PanelEmpty } from '../components/PanelEmpty.tsx';
import { GOALS } from '../copy.ts';
import { useActivity } from '../queries.ts';
import { PanelState } from './PanelState.tsx';

export function LogPanel({ id }: { id: string }): ReactNode {
  const read = useActivity(id);
  const entries: TimelineEntry[] = (read.data?.items ?? []).map((entry) => ({ id: entry.id, title: entry.summary, meta: GOALS.meta(entry.actor.displayName, formatDateTime(entry.createdAt)) }));
  return (
    <PanelState read={read} failed={GOALS.log.failed}>
      <Timeline label={GOALS.log.label} entries={entries} empty={<PanelEmpty title={GOALS.log.empty.title}>{GOALS.log.empty.body}</PanelEmpty>} />
    </PanelState>
  );
}
