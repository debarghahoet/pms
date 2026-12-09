// The tab of action items across meetings: who owns them and which are open come from the URL, a tick shows at once.
import type { WsMeetingActions } from '@pms/contracts/api';
import { Button, DataTable, EmptyState } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { writeMessage } from '../../../shared/write.ts';
import styles from '../components/components.module.css';
import { useTickItem } from '../components/useTickItem.ts';
import { WriteError } from '../components/WriteError.tsx';
import { ONE_ON_ONES } from '../copy.ts';
import { type ActionOwner, type ActionState, listHref, type OneOnOnesSearch } from '../model.ts';
import { actionColumns } from './columns.tsx';
import { ActionFilters } from './filters.tsx';

export interface ActionsPanelProps {
  actions: WsMeetingActions | null;
  search: OneOnOnesSearch;
  today: string;
  me: string;
  viewOnly: boolean;
  onSchedule: () => void;
}

export function ActionsPanel({ actions, search, today, me, viewOnly, onSchedule }: ActionsPanelProps): ReactNode {
  const router = useRouter();
  const owner: ActionOwner = search.owner ?? 'me';
  const state: ActionState = search.state ?? 'open';
  const ticks = useTickItem();
  const go = (change: Partial<OneOnOnesSearch>): void => void router.navigate({ href: listHref({ tab: 'actions', owner, state, ...change }) });
  const columns = actionColumns({
    today,
    me,
    viewOnly,
    isDone: (row) => ticks.isDone(row.item.id, row.item.done),
    onTick: (row, done) => ticks.tick({ meetingId: row.meeting.id, itemId: row.item.id }, done),
  });
  const words = ONE_ON_ONES.empty.actions;
  return (
    <div className={styles.stack}>
      <ActionFilters owner={owner} state={state} onChange={go} />
      <WriteError message={writeMessage(ticks.refusal)} />
      <DataTable
        caption={ONE_ON_ONES.actions.caption}
        columns={columns}
        rows={actions?.items ?? []}
        rowKey={(row) => row.item.id}
        density="control"
        empty={
          <EmptyState
            title={words.title}
            headingLevel={2}
            reserveRows={6}
            action={
              <Button {...viewOnlyProps(viewOnly)} onPress={onSchedule}>
                {ONE_ON_ONES.empty.action}
              </Button>
            }
          >
            {state === 'done' ? words.done : owner === 'them' ? words.them : words.body}
          </EmptyState>
        }
      />
      {actions?.hasMore ? <p className={styles.muted}>{ONE_ON_ONES.list.more}</p> : null}
    </div>
  );
}
