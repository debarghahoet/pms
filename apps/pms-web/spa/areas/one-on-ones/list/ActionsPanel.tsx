// The tab of action items across meetings: who owns them and which are open come from the URL, a tick shows at once.
import type { WsMeetingActions } from '@pms/contracts/api';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { writeMessage } from '../../../shared/write.ts';
import { useTickItem } from '../components/useTickItem.ts';
import { WriteError } from '../components/WriteError.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import { type ActionOwner, type ActionState, listHref, type OneOnOnesSearch } from '../model.ts';
import { actionColumns } from './columns.tsx';
import { ActionFilters } from './filters.tsx';
import { TableCard } from './TableCard.tsx';

export interface ActionsPanelProps {
  actions: WsMeetingActions | null;
  search: OneOnOnesSearch;
  today: string;
  me: string;
  viewOnly: boolean;
  /** The figures, after the card (the list is the screen's job: ui-standards 5.8). */
  tiles: ReactNode;
}

export function ActionsPanel({ actions, search, today, me, viewOnly, tiles }: ActionsPanelProps): ReactNode {
  const router = useRouter();
  const owner: ActionOwner = search.owner ?? 'me';
  const state: ActionState = search.state ?? 'open';
  const ticks = useTickItem();
  const go = (change: Partial<OneOnOnesSearch>): void => void router.navigate({ href: listHref({ tab: 'actions', owner, state, ...change }) });
  const columns = actionColumns({
    today,
    me,
    viewOnly,
    owner,
    state,
    isDone: (row) => ticks.isDone(row.item.id, row.item.done),
    onTick: (row, done) => ticks.tick({ meetingId: row.meeting.id, itemId: row.item.id }, done),
  });
  const words = ONE_ON_ONES.empty.actions;
  return (
    <>
      <ActionFilters owner={owner} state={state} onChange={go} />
      <WriteError message={writeMessage(ticks.refusal)} />
      <TableCard
        key={`${owner}-${state}`}
        tour="one-on-ones.list"
        heading={ONE_ON_ONES.list.card.actions}
        info={ONE_ON_ONES.list.card.info.actions}
        caption={ONE_ON_ONES.actions.caption}
        columns={columns}
        rows={actions?.items ?? []}
        rowKey={(row) => row.item.id}
        icon="tasks"
        truncated={actions?.hasMore === true}
        empty={{ message: state === 'done' ? words.done : owner === 'them' ? words.them : words.message }}
      />
      {tiles}
    </>
  );
}
