// The list page: the three figures that matter, then Upcoming, Past and My action items (and, for an administrator,
// every meeting as a header). The tab and its filters live in the URL; the schedule dialog has its own key.
import { WS_MEETINGS_ENDPOINTS, type WsMeetingActionRow, type WsMeetingSummary } from '@pms/contracts/api';
import { Button, Checkbox, DataTable, type DataTableColumn, EmptyState, InlineMessage, Link, StatusChip, Tabs } from '@pms/ui';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { istToday } from '../../format.ts';
import { Page, PageError } from '../../shared/layout.tsx';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWrite, writeMessage } from '../../shared/write.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { ONE_ON_ONES } from './copy.ts';
import { type ActionOwner, type ActionState, type EveryoneWhen, listHref, meetingHref, type OneOnOnesSearch, shortDate, isLate } from './model.ts';
import styles from './one-on-ones.module.css';
import { ACTION_COLUMNS, ActionFilters, EveryoneFilters, meetingColumns, PersonCell, Tiles } from './parts.tsx';
import type { ListData } from './queries.ts';
import { ScheduleDialog } from './schedule.tsx';

const listApi = getRouteApi('/signed-in/one-on-ones');

export function OneOnOnesPage(): ReactNode {
  const { data, outOfDate } = listApi.useLoaderData();
  const search = listApi.useSearch();
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const schedule = useSearchOverlay('schedule');
  const [today] = useState(istToday);
  const admin = session.capabilities.includes('workspace.admin');
  const tab = search.tab === 'everyone' && !admin ? 'upcoming' : (search.tab ?? 'upcoming');

  if (data === null) {
    return (
      <Page title={ONE_ON_ONES.title}>
        <PageError>{ONE_ON_ONES.failed}</PageError>
      </Page>
    );
  }

  const openSchedule = (): void => schedule.open('new');
  return (
    <Page
      title={ONE_ON_ONES.title}
      actions={
        <Button variant="primary" data-tour="one-on-ones.primary" {...viewOnlyProps(viewOnly)} onPress={openSchedule}>
          {ONE_ON_ONES.schedule}
        </Button>
      }
    >
      {outOfDate ? <PageError variant="warning" /> : null}
      <div className={styles.stack}>
        <Tiles figures={data.figures} today={today} me={session.person.id} />
        <div data-tour="one-on-ones.views">
          <Tabs
            aria-label={ONE_ON_ONES.tabs.label}
            selectedKey={tab}
            tabs={[
              { id: 'upcoming', label: ONE_ON_ONES.tabs.upcoming, count: data.figures.upcoming, href: listHref({ tab: 'upcoming' }) },
              { id: 'past', label: ONE_ON_ONES.tabs.past, href: listHref({ tab: 'past' }) },
              { id: 'actions', label: ONE_ON_ONES.tabs.actions, count: data.figures.openActionItems, href: listHref({ tab: 'actions' }) },
              ...(admin ? [{ id: 'everyone', label: ONE_ON_ONES.tabs.everyone, href: listHref({ tab: 'everyone' }) }] : []),
            ]}
          >
            <div data-tour="one-on-ones.list" className="motion-rise">
              {tab === 'actions' ? (
                <ActionsPanel data={data} search={search} today={today} me={session.person.id} viewOnly={viewOnly} onSchedule={openSchedule} />
              ) : (
                <MeetingsPanel data={data} tab={tab} search={search} today={today} me={session.person.id} viewOnly={viewOnly} onSchedule={openSchedule} />
              )}
            </div>
          </Tabs>
        </div>
      </div>
      <ScheduleDialog isOpen={schedule.value !== undefined} onOpenChange={schedule.onOpenChange} />
    </Page>
  );
}

interface PanelProps {
  data: ListData;
  search: OneOnOnesSearch;
  today: string;
  me: string;
  viewOnly: boolean;
  onSchedule: () => void;
}

function MeetingsPanel({ data, tab, search, today, me, viewOnly, onSchedule }: PanelProps & { tab: 'upcoming' | 'past' | 'everyone' }): ReactNode {
  const router = useRouter();
  const words = ONE_ON_ONES;
  const everyone = tab === 'everyone';
  const when: EveryoneWhen = tab === 'past' ? 'past' : everyone ? (search.when ?? 'upcoming') : 'upcoming';
  const empty = everyone ? words.empty.everyone : words.empty[when];
  const rows: readonly WsMeetingSummary[] = data.list.items;
  return (
    <div className={styles.stack}>
      {everyone ? <EveryoneFilters when={when} onChange={(next) => void router.navigate({ href: listHref({ tab: 'everyone', when: next === 'past' ? 'past' : undefined }) })} /> : null}
      <DataTable
        caption={everyone ? words.list.caption.everyone : words.list.caption[when]}
        columns={meetingColumns(everyone ? 'everyone' : 'mine', today, me)}
        rows={rows}
        rowKey={(row) => row.id}
        rowHref={(row) => meetingHref(row.id)}
        empty={
          <EmptyState
            title={empty.title}
            headingLevel={3}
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
      {data.list.hasMore ? <p className={styles.note}>{words.list.more}</p> : null}
    </div>
  );
}

function ActionsPanel({ data, search, today, me, viewOnly, onSchedule }: PanelProps): ReactNode {
  const router = useRouter();
  const words = ONE_ON_ONES.actions;
  const owner: ActionOwner = search.owner ?? 'me';
  const state: ActionState = search.state ?? 'open';
  // a tick shows at once and stands until the list has been read again; a refusal puts it back
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  // the last refusal, held here: the mutation's own error is the latest call's, which a quick second tick would clear
  const [refused, setRefused] = useState<unknown>(null);
  const toggle = useWrite(
    (api, v: { meetingId: string; itemId: string; done: boolean }, idempotencyKey) =>
      api.request(WS_MEETINGS_ENDPOINTS['API-248'], { params: { id: v.meetingId, itemId: v.itemId }, body: { done: v.done }, idempotencyKey }).then((answer) => answer.data),
    { invalidates: [['home']] },
  );
  const tick = (row: WsMeetingActionRow, done: boolean): void => {
    setTicks((current) => ({ ...current, [row.item.id]: done }));
    setRefused(null);
    // `mutate`'s own callbacks fire for the latest call only, so a tick followed quickly by another would never clear
    void toggle
      .mutateAsync({ meetingId: row.meeting.id, itemId: row.item.id, done })
      .catch((error: unknown) => setRefused(error))
      .finally(() => setTicks((current) => Object.fromEntries(Object.entries(current).filter(([id]) => id !== row.item.id))));
  };
  const go = (change: Partial<OneOnOnesSearch>): void => void router.navigate({ href: listHref({ tab: 'actions', owner, state, ...change }) });

  const columns: DataTableColumn<WsMeetingActionRow>[] = [
    {
      ...ACTION_COLUMNS[0],
      cell: (row) => {
        const done = ticks[row.item.id] ?? row.item.done;
        return viewOnly ? (
          <span className={styles.cellRow}>
            <span className={styles.itemText} data-done={done}>
              {row.item.text}
            </span>
            <StatusChip tone={done ? 'positive' : 'neutral'}>{done ? words.done : words.open}</StatusChip>
          </span>
        ) : (
          <Checkbox label={row.item.text} isSelected={done} onChange={(next) => tick(row, next)} />
        );
      },
    },
    {
      ...ACTION_COLUMNS[1],
      cell: (row) => {
        const person = row.item.ownerId === row.meeting.organizer.id ? row.meeting.organizer : row.meeting.participant;
        return <PersonCell name={person.displayName} detail={person.id === me ? words.you : null} />;
      },
    },
    {
      ...ACTION_COLUMNS[2],
      cell: (row) => {
        const done = ticks[row.item.id] ?? row.item.done;
        if (row.item.dueOn === null) return <span className={styles.muted}>{words.noDue}</span>;
        const late = isLate({ dueOn: row.item.dueOn, done }, today);
        return (
          <span className={styles.cellRow}>
            <span className={styles.name}>{shortDate(row.item.dueOn, today)}</span>
            {late ? <StatusChip tone="warning">{words.overdue}</StatusChip> : null}
          </span>
        );
      },
    },
    {
      ...ACTION_COLUMNS[3],
      cell: (row) => {
        const other = row.meeting.organizer.id === me ? row.meeting.participant : row.meeting.organizer;
        return (
          <Link href={meetingHref(row.meeting.id)}>{words.from(other.displayName, shortDate(row.meeting.scheduledOn, today))}</Link>
        );
      },
    },
  ];

  const empty = state === 'done' ? ONE_ON_ONES.empty.actions.done : owner === 'them' ? ONE_ON_ONES.empty.actions.them : ONE_ON_ONES.empty.actions.body;
  const message = writeMessage(refused);
  const rows = data.actions?.items ?? [];
  return (
    <div className={styles.stack}>
      <ActionFilters owner={owner} state={state} onChange={go} />
      {message ? (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      ) : null}
      <DataTable
        caption={words.caption}
        columns={columns}
        rows={rows}
        rowKey={(row) => row.item.id}
        density="control"
        empty={
          <EmptyState
            title={ONE_ON_ONES.empty.actions.title}
            headingLevel={3}
            reserveRows={6}
            action={
              <Button {...viewOnlyProps(viewOnly)} onPress={onSchedule}>
                {ONE_ON_ONES.empty.action}
              </Button>
            }
          >
            {empty}
          </EmptyState>
        }
      />
      {data.actions?.hasMore ? <p className={styles.note}>{ONE_ON_ONES.list.more}</p> : null}
    </div>
  );
}
