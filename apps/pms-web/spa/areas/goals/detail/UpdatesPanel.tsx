// The Updates tab: every progress update on the goal's key results, newest first, as a history.
import { Timeline, type TimelineEntry } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDateTime } from '../../../format.ts';
import { PanelEmpty } from '../components/PanelEmpty.tsx';
import { GOALS } from '../copy.ts';
import { formatValue } from '../model.ts';
import { useUpdates } from '../queries.ts';
import { PanelState } from './PanelState.tsx';

export function UpdatesPanel({ id }: { id: string }): ReactNode {
  const read = useUpdates(id);
  const entries: TimelineEntry[] = (read.data?.items ?? []).map((update) => ({
    id: update.id,
    title: GOALS.updates.entry(update.keyResultTitle, formatValue(update.metric, update.unit, update.value), GOALS.statuses[update.status]),
    meta: GOALS.meta(update.author.displayName, formatDateTime(update.createdAt)),
    ...(update.note === '' ? {} : { body: update.note }),
  }));
  return (
    <PanelState read={read} failed={GOALS.updates.failed}>
      <Timeline label={GOALS.updates.label} entries={entries} empty={<PanelEmpty title={GOALS.updates.empty.title}>{GOALS.updates.empty.body}</PanelEmpty>} />
    </PanelState>
  );
}
