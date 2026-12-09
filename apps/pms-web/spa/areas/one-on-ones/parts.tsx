// Parts the page and its skeleton share, so the loading state stands in the same boxes as the loaded one: the three
// figures above the tabs, the filters above a tab's list, a person's cell, the meeting list's columns and the action
// items table's. Imported by ./skeleton.tsx, so it stays small.
import type { WsMeetingFigures, WsMeetingSummary } from '@pms/contracts/api';
import { Avatar, Card, cx, type DataTableColumn, Delta, Link, Select, SelectItem, SkeletonBar, StatTile, StatusChip, type StatusTone, Toolbar } from '@pms/ui';
import type { ReactNode } from 'react';
import { daysBetween } from '../../format.ts';
import { CardGrid } from '../../shared/layout.tsx';
import { ONE_ON_ONES } from './copy.ts';
import { type ActionOwner, type ActionState, type EveryoneWhen, isOverdue, listHref, meetingHref, otherPerson, shortDate } from './model.ts';
import styles from './one-on-ones.module.css';

/** The words for how far off a day is: "Today", "Tomorrow", "In 5 days". */
function whenWords(date: string, today: string): string {
  const days = daysBetween(today, date);
  if (days <= 0) return ONE_ON_ONES.tiles.today;
  return days === 1 ? ONE_ON_ONES.tiles.tomorrow : ONE_ON_ONES.tiles.inDays(days);
}

/** `15:30` on a meeting's day, for a line of words. */
export const whenOf = (meeting: Pick<WsMeetingSummary, 'scheduledOn' | 'startTime'>, today: string): string =>
  meeting.startTime === null ? shortDate(meeting.scheduledOn, today) : `${shortDate(meeting.scheduledOn, today)}, ${ONE_ON_ONES.time(meeting.startTime)}`;

/**
 * The three figures: the next meeting, the action items still open and the meetings held in the last 30 days, each
 * with its comparison and the way to the records behind it. `figures` is null while loading, and the tiles keep their boxes.
 */
export function Tiles({ figures, today, me }: { figures: WsMeetingFigures | null; today: string; me: string }): ReactNode {
  const loading = figures === null;
  const next = figures?.next ?? null;
  const link = (href: string, label: string): ReactNode =>
    loading ? (
      <div className={styles.tileLink}>
        <SkeletonBar width="40%" />
      </div>
    ) : (
      <div className={styles.tileLink}>
        <Link variant="standalone" href={href} goTo>
          {label}
        </Link>
      </div>
    );
  const held = figures?.completedLast30 ?? 0;
  const before = figures?.completedPrevious30 ?? 0;
  return (
    <CardGrid columns={3} dense>
      <Card footer={link(next === null ? listHref({ schedule: 'new' }) : meetingHref(next.id), next === null ? ONE_ON_ONES.tiles.scheduleOne : ONE_ON_ONES.tiles.openNext)}>
        <StatTile
          surface="none"
          label={ONE_ON_ONES.tiles.next}
          value={next === null ? ONE_ON_ONES.tiles.nextNone : whenWords(next.scheduledOn, today)}
          helper={next === null ? ONE_ON_ONES.tiles.nextEmpty : ONE_ON_ONES.tiles.nextWith(otherPerson(next, me).displayName, whenOf(next, today))}
          loading={loading}
        />
      </Card>
      <Card footer={link(listHref({ tab: 'actions' }), ONE_ON_ONES.tiles.showActions)}>
        <StatTile
          surface="none"
          label={ONE_ON_ONES.tiles.actions}
          value={figures?.openActionItems ?? 0}
          countUp
          unit={ONE_ON_ONES.tiles.actionsUnit}
          tone={(figures?.overdueActionItems ?? 0) > 0 ? 'warning' : 'neutral'}
          helper={(figures?.overdueActionItems ?? 0) > 0 ? ONE_ON_ONES.tiles.overdue(figures?.overdueActionItems ?? 0) : ONE_ON_ONES.tiles.noneOverdue}
          loading={loading}
        />
      </Card>
      <Card footer={link(listHref({ tab: 'past' }), ONE_ON_ONES.tiles.showPast)}>
        <StatTile
          surface="none"
          label={ONE_ON_ONES.tiles.completed}
          value={held}
          countUp
          helper={before === 0 ? ONE_ON_ONES.tiles.noEarlier : <Delta value={held - before} period={ONE_ON_ONES.tiles.vsEarlier} />}
          loading={loading}
        />
      </Card>
    </CardGrid>
  );
}

/** A person as a list names them: an avatar beside their name and a muted line. */
export function PersonCell({ name, detail }: { name: string; detail?: string | null }): ReactNode {
  return (
    <span className={styles.person}>
      <Avatar name={name} size="md" />
      <span className={styles.words}>
        <span className={styles.name}>{name}</span>
        {detail ? <span className={styles.muted}>{detail}</span> : null}
      </span>
    </span>
  );
}

/** A meeting's status as a word, with the tone that supports it. A scheduled meeting whose day has gone by says so. */
export function StateChip({ meeting, today }: { meeting: Pick<WsMeetingSummary, 'state' | 'scheduledOn'>; today: string }): ReactNode {
  if (isOverdue(meeting, today)) return <StatusChip tone="warning">{ONE_ON_ONES.state.overdue}</StatusChip>;
  const tone: StatusTone = meeting.state === 'completed' ? 'positive' : meeting.state === 'scheduled' ? 'info' : 'neutral';
  return <StatusChip tone={tone}>{ONE_ON_ONES.state[meeting.state]}</StatusChip>;
}

/** The meeting list's columns. `everyone` is an administrator's view: both people, and nothing from inside the meeting. */
export function meetingColumns(kind: 'mine' | 'everyone', today: string, me: string): DataTableColumn<WsMeetingSummary>[] {
  const words = ONE_ON_ONES.list;
  const first: DataTableColumn<WsMeetingSummary> =
    kind === 'mine'
      ? {
          id: 'with',
          header: words.columns.with,
          width: '28%',
          cell: (row) => {
            const other = otherPerson(row, me);
            return <PersonCell name={other.displayName} detail={other.designation} />;
          },
        }
      : {
          id: 'between',
          header: words.columns.between,
          width: '34%',
          cell: (row) => <span className={styles.name}>{words.and(row.organizer.displayName, row.participant.displayName)}</span>,
        };
  const columns: DataTableColumn<WsMeetingSummary>[] = [
    first,
    { id: 'when', header: words.columns.when, width: '22%', cell: (row) => <span className={styles.name}>{whenOf(row, today)}</span> },
    { id: 'repeats', header: words.columns.repeats, width: '16%', cell: (row) => <span className={styles.muted}>{ONE_ON_ONES.cadence[row.cadence]}</span> },
  ];
  if (kind === 'mine') {
    columns.push({
      id: 'open',
      header: words.columns.open,
      width: '20%',
      cell: (row) =>
        row.open === null || (row.open.talkingPoints === 0 && row.open.actionItems === 0) ? (
          <span className={styles.muted}>{words.nothingOpen}</span>
        ) : (
          <span className={styles.muted}>{words.openItems(row.open.talkingPoints, row.open.actionItems)}</span>
        ),
    });
  }
  columns.push({ id: 'status', header: words.columns.status, width: '14%', cell: (row) => <StateChip meeting={row} today={today} /> });
  return columns;
}

/** The action items table's columns, without their cells: the page adds them, the skeleton leaves them empty. */
export const ACTION_COLUMNS = [
  { id: 'item', header: ONE_ON_ONES.actions.columns.item, width: '38%' },
  { id: 'owner', header: ONE_ON_ONES.actions.columns.owner, width: '20%' },
  { id: 'due', header: ONE_ON_ONES.actions.columns.due, width: '18%' },
  { id: 'from', header: ONE_ON_ONES.actions.columns.from, width: '24%' },
] as const;

/** The action items tab's filters: whose items, and which. The skeleton shows them with the URL's values and no `onChange`. */
export function ActionFilters({
  owner,
  state,
  onChange,
}: {
  owner: ActionOwner;
  state: ActionState;
  onChange?: (change: { owner?: ActionOwner; state?: ActionState }) => void;
}): ReactNode {
  const words = ONE_ON_ONES.actions;
  return (
    <Toolbar aria-label={words.filtersLabel}>
      <Select<{ id: ActionOwner; name: string }>
        className={cx(styles.filter)}
        label={words.owner.label}
        items={[
          { id: 'me', name: words.owner.me },
          { id: 'them', name: words.owner.them },
          { id: 'all', name: words.owner.all },
        ]}
        value={owner}
        onChange={(key) => onChange?.({ owner: key === 'them' || key === 'all' ? key : 'me' })}
      >
        {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
      </Select>
      <Select<{ id: ActionState; name: string }>
        className={cx(styles.filter)}
        label={words.state.label}
        items={[
          { id: 'open', name: words.state.open },
          { id: 'done', name: words.state.done },
          { id: 'all', name: words.state.all },
        ]}
        value={state}
        onChange={(key) => onChange?.({ state: key === 'done' || key === 'all' ? key : 'open' })}
      >
        {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
      </Select>
    </Toolbar>
  );
}

/** The tab of everyone's meetings: which meetings, and the line that says what an administrator sees of them. */
export function EveryoneFilters({ when, onChange }: { when: EveryoneWhen; onChange?: (when: EveryoneWhen) => void }): ReactNode {
  const words = ONE_ON_ONES.list;
  return (
    <>
      <Toolbar aria-label={words.filtersLabel}>
        <Select<{ id: EveryoneWhen; name: string }>
          className={cx(styles.filter)}
          label={words.when.label}
          items={[
            { id: 'upcoming', name: words.when.upcoming },
            { id: 'past', name: words.when.past },
          ]}
          value={when}
          onChange={(key) => onChange?.(key === 'past' ? 'past' : 'upcoming')}
        >
          {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
        </Select>
      </Toolbar>
      <p className={styles.note}>{words.everyoneNote}</p>
    </>
  );
}
