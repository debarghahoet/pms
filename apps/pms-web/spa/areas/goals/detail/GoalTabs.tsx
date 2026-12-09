// The tabs under a goal's summary: its key results, its progress updates, its comments and its change log. Only the selected
// tab is drawn, so the reads behind the other three wait until someone opens them.
import type { WsOkrObjectiveDetail } from '@pms/contracts/api';
import { Tabs } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { GOALS } from '../copy.ts';
import { CommentsPanel } from './CommentsPanel.tsx';
import { type KeyResultActions, KeyResultsPanel } from './KeyResultsPanel.tsx';
import { LogPanel } from './LogPanel.tsx';
import { UpdatesPanel } from './UpdatesPanel.tsx';

interface GoalTabsProps {
  detail: WsOkrObjectiveDetail;
  actions: KeyResultActions;
}

function Panel({ selected, detail, actions }: GoalTabsProps & { selected: string }): ReactNode {
  const id = detail.objective.id;
  switch (selected) {
    case 'updates':
      return <UpdatesPanel id={id} />;
    case 'comments':
      return <CommentsPanel id={id} />;
    case 'log':
      return <LogPanel id={id} />;
    default:
      return <KeyResultsPanel detail={detail} actions={actions} />;
  }
}

export function GoalTabs({ detail, actions }: GoalTabsProps): ReactNode {
  const [tab, setTab] = useState('keyResults');
  return (
    <Tabs
      aria-label={GOALS.drawer.tabs.label}
      tabs={[
        { id: 'keyResults', label: GOALS.drawer.tabs.keyResults, count: detail.keyResults.length },
        { id: 'updates', label: GOALS.drawer.tabs.updates },
        { id: 'comments', label: GOALS.drawer.tabs.comments },
        { id: 'log', label: GOALS.drawer.tabs.log },
      ]}
      selectedKey={tab}
      onSelectionChange={setTab}
    >
      {(selected) => <Panel selected={selected} detail={detail} actions={actions} />}
    </Tabs>
  );
}
