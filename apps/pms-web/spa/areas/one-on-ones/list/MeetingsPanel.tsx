// A tab that lists meetings: upcoming, past, or (for an administrator) everyone's, in one table card. Each row is a link to its meeting.
import type { WsMeetingList } from '@pms/contracts/api';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { ONE_ON_ONES } from '../copy.ts';
import { type EveryoneWhen, listHref, meetingHref, type OneOnOnesSearch } from '../model.ts';
import { meetingColumns } from './columns.tsx';
import { EveryoneFilters } from './filters.tsx';
import { TableCard } from './TableCard.tsx';

export interface MeetingsPanelProps {
  list: WsMeetingList;
  tab: 'upcoming' | 'past' | 'everyone';
  search: OneOnOnesSearch;
  today: string;
  me: string;
  /** The figures, after the card (the list is the screen's job: ui-standards 5.8). */
  tiles: ReactNode;
}

export function MeetingsPanel({ list, tab, search, today, me, tiles }: MeetingsPanelProps): ReactNode {
  const router = useRouter();
  const words = ONE_ON_ONES;
  const everyone = tab === 'everyone';
  const when: EveryoneWhen = tab === 'past' ? 'past' : everyone ? (search.when ?? 'upcoming') : 'upcoming';
  const empty = everyone ? words.empty.everyone : words.empty[when];
  return (
    <>
      {everyone ? <EveryoneFilters when={when} onChange={(next) => void router.navigate({ href: listHref({ tab: 'everyone', when: next === 'past' ? 'past' : undefined }) })} /> : null}
      <TableCard
        key={`${tab}-${when}`}
        tour="one-on-ones.list"
        heading={everyone ? words.list.card.everyone : words.list.card[when]}
        info={everyone ? words.list.everyoneNote : words.list.card.info[when]}
        caption={everyone ? words.list.caption.everyone : words.list.caption[when]}
        columns={meetingColumns(everyone ? 'everyone' : 'mine', today, me)}
        rows={list.items}
        rowKey={(row) => row.id}
        rowHref={(row) => meetingHref(row.id)}
        truncated={list.hasMore}
        empty={{ message: empty }}
      />
      {tiles}
    </>
  );
}
