// The columns of the list's two tables, which the skeleton shares: the meetings' (mine, or an administrator's of
// everyone) and the action items'. The skeleton takes the headers and leaves the cells empty.
import type { WsMeetingActionRow, WsMeetingSummary } from '@pms/contracts/api';
import { Checkbox, type DataTableColumn, Link } from '@pms/ui';
import { PersonCell } from '../components/PersonCell.tsx';
import { StateChip } from '../components/StateChip.tsx';
import cell from '../components/components.module.css';
import { ONE_ON_ONES } from '../copy.ts';
import { isLate, meetingHref, otherPerson, shortDate, whenOf } from '../model.ts';
import { StateChip as Chip } from '../../../shared/status/StateChip.tsx';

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
          cell: (row) => <span className={cell.name}>{words.and(row.organizer.displayName, row.participant.displayName)}</span>,
        };
  const columns: DataTableColumn<WsMeetingSummary>[] = [
    first,
    { id: 'when', header: words.columns.when, width: '22%', cell: (row) => <span className={cell.name}>{whenOf(row, today)}</span> },
    { id: 'repeats', header: words.columns.repeats, width: '16%', cell: (row) => <span className={cell.muted}>{ONE_ON_ONES.cadence[row.cadence]}</span> },
  ];
  columns.push({ id: 'status', header: words.columns.status, width: '14%', cell: (row) => <StateChip meeting={row} today={today} /> });
  if (kind === 'mine') {
    columns.push({
      id: 'open',
      header: words.columns.open,
      align: 'end',
      width: '20%',
      cell: (row) => (
        <span className={cell.muted}>
          {row.open === null || (row.open.talkingPoints === 0 && row.open.actionItems === 0) ? words.nothingOpen : words.openItems(row.open.talkingPoints, row.open.actionItems)}
        </span>
      ),
    });
  }
  return columns;
}

/** The action items table's columns, without their cells: `actionColumns` adds them, the skeleton leaves them empty. */
export const ACTION_COLUMNS = [
  { id: 'item', header: ONE_ON_ONES.actions.columns.item, width: '38%' },
  { id: 'owner', header: ONE_ON_ONES.actions.columns.owner, width: '20%' },
  { id: 'due', header: ONE_ON_ONES.actions.columns.due, width: '18%' },
  { id: 'from', header: ONE_ON_ONES.actions.columns.from, width: '24%' },
] as const;

export interface ActionColumnsOptions {
  today: string;
  me: string;
  /** View only: a status chip instead of a box to tick. */
  viewOnly: boolean;
  /** The item's state on screen, a tick in flight included. */
  isDone: (row: WsMeetingActionRow) => boolean;
  onTick: (row: WsMeetingActionRow, done: boolean) => void;
}

/** The action items table's columns: the item, its owner, when it is due and the meeting it came from. */
export function actionColumns({ today, me, viewOnly, isDone, onTick }: ActionColumnsOptions): DataTableColumn<WsMeetingActionRow>[] {
  const words = ONE_ON_ONES.actions;
  return [
    {
      ...ACTION_COLUMNS[0],
      cell: (row) => {
        const done = isDone(row);
        return viewOnly ? (
          <span className={cell.cellRow}>
            <span className={cell.name} data-done={done}>
              {row.item.text}
            </span>
            <Chip kind="meeting" state={done ? 'action_done' : 'action_open'}>{done ? words.done : words.open}</Chip>
          </span>
        ) : (
          <Checkbox label={row.item.text} isSelected={done} onChange={(next) => onTick(row, next)} />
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
        if (row.item.dueOn === null) return <span className={cell.muted}>{words.noDue}</span>;
        const late = isLate({ dueOn: row.item.dueOn, done: isDone(row) }, today);
        return (
          <span className={cell.cellRow}>
            <span className={cell.name}>{shortDate(row.item.dueOn, today)}</span>
            {late ? <Chip kind="meeting" state="action_overdue">{words.overdue}</Chip> : null}
          </span>
        );
      },
    },
    {
      ...ACTION_COLUMNS[3],
      cell: (row) => <Link href={meetingHref(row.meeting.id)}>{words.from(otherPerson(row.meeting, me).displayName, shortDate(row.meeting.scheduledOn, today))}</Link>,
    },
  ];
}
