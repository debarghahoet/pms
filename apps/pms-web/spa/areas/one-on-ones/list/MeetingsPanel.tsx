// A tab that lists meetings: upcoming, past, or (for an administrator) everyone's. Each row is a link to its meeting.
import type { WsMeetingList } from '@pms/contracts/api';
import { Button, DataTable, EmptyState } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { viewOnlyProps } from '../../../shared/viewAs/index.ts';
import styles from '../components/components.module.css';
import { ONE_ON_ONES } from '../copy.ts';
import { type EveryoneWhen, listHref, meetingHref, type OneOnOnesSearch } from '../model.ts';
import { meetingColumns } from './columns.tsx';
import { EveryoneFilters } from './filters.tsx';

export interface MeetingsPanelProps {
  list: WsMeetingList;
  tab: 'upcoming' | 'past' | 'everyone';
  search: OneOnOnesSearch;
  today: string;
  me: string;
  viewOnly: boolean;
  onSchedule: () => void;
}

export function MeetingsPanel({ list, tab, search, today, me, viewOnly, onSchedule }: MeetingsPanelProps): ReactNode {
  const router = useRouter();
  const words = ONE_ON_ONES;
  const everyone = tab === 'everyone';
  const when: EveryoneWhen = tab === 'past' ? 'past' : everyone ? (search.when ?? 'upcoming') : 'upcoming';
  const empty = everyone ? words.empty.everyone : words.empty[when];
  return (
    <div className={styles.stack}>
      {everyone ? <EveryoneFilters when={when} onChange={(next) => void router.navigate({ href: listHref({ tab: 'everyone', when: next === 'past' ? 'past' : undefined }) })} /> : null}
      <DataTable
        caption={everyone ? words.list.caption.everyone : words.list.caption[when]}
        columns={meetingColumns(everyone ? 'everyone' : 'mine', today, me)}
        rows={list.items}
        rowKey={(row) => row.id}
        rowHref={(row) => meetingHref(row.id)}
        empty={
          // under the page's title and the figures, with no heading of the tab's own: an h2, so the outline does not skip
          <EmptyState
            title={empty.title}
            headingLevel={2}
            reserveRows={6}
            action={
              everyone ? undefined : (
                <Button {...viewOnlyProps(viewOnly)} onPress={onSchedule}>
                  {words.empty.action}
                </Button>
              )
            }
          >
            {empty.body}
          </EmptyState>
        }
      />
      {list.hasMore ? <p className={styles.muted}>{words.list.more}</p> : null}
    </div>
  );
}
