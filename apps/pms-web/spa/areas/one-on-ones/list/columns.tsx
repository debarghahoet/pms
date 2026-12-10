// The columns of the list's two tables, which the skeleton shares: the meetings' (mine, or an administrator's of
// everyone) and the action items'. The skeleton takes the headers and leaves the cells empty.
import type { WsMeetingActionRow, WsMeetingSummary } from '@pms/contracts/api';
import { Checkbox, type DataTableColumn, Link } from '@pms/ui';
import type { ReactNode } from 'react';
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
            return <PersonCell name={other.displayName} />;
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

/**
 * The action items table's columns, without their cells: `actionColumns` adds them, the skeleton leaves them empty. With the owner
 * filter on "Me" every row's owner is the same person, so the filter says it and the column goes (ui-standards 5.4).
 */
export function actionColumnHeads(owner: 'me' | 'them' | 'all'): { id: 'item' | 'owner' | 'due' | 'from'; header: string; width: string }[] {
  const heads = ONE_ON_ONES.actions.columns;
  return owner === 'me'
    ? [
        { id: 'item', header: heads.item, width: '50%' },
        { id: 'due', header: heads.due, width: '22%' },
        { id: 'from', header: heads.from, width: '28%' },
      ]
    : [
        { id: 'item', header: heads.item, width: '38%' },
        { id: 'owner', header: heads.owner, width: '20%' },
        { id: 'due', header: heads.due, width: '18%' },
        { id: 'from', header: heads.from, width: '24%' },
      ];
}

export interface ActionColumnsOptions {
  today: string;
  me: string;
  /** The list's owner and status filters: what they fix is not said again on each row. */
  owner: 'me' | 'them' | 'all';
  state: 'open' | 'done' | 'all';
  /** View only: a status chip instead of a box to tick. */
  viewOnly: boolean;
  /** The item's state on screen, a tick in flight included. */
  isDone: (row: WsMeetingActionRow) => boolean;
  onTick: (row: WsMeetingActionRow, done: boolean) => void;
}

/** The action items table's columns: the item, its owner (unless the filter fixes it), when it is due and the meeting it came from. */
export function actionColumns({ today, me, owner, state, viewOnly, isDone, onTick }: ActionColumnsOptions): DataTableColumn<WsMeetingActionRow>[] {
  const words = ONE_ON_ONES.actions;
  const cells: Record<string, (row: WsMeetingActionRow) => ReactNode> = {
    item: (row) => {
      const done = isDone(row);
      return viewOnly ? (
        <span className={cell.cellRow}>
          <span className={cell.name} data-done={done}>
            {row.item.text}
          </span>
          {/* the status filter fixes every row's state, so the chip says it only on "All" */}
          {state === 'all' ? <Chip kind="meeting" state={done ? 'action_done' : 'action_open'}>{done ? words.done : words.open}</Chip> : null}
        </span>
      ) : (
        <Checkbox label={row.item.text} isSelected={done} onChange={(next) => onTick(row, next)} />
      );
    },
    owner: (row) => {
      const person = row.item.ownerId === row.meeting.organizer.id ? row.meeting.organizer : row.meeting.participant;
      return <PersonCell name={person.displayName} tag={person.id === me ? words.you : null} />;
    },
    due: (row) => {
      if (row.item.dueOn === null) return <span className={cell.muted}>{words.noDue}</span>;
      const late = isLate({ dueOn: row.item.dueOn, done: isDone(row) }, today);
      return (
        <span className={cell.cellRow}>
          <span className={cell.name}>{shortDate(row.item.dueOn, today)}</span>
          {late ? <Chip kind="meeting" state="action_overdue">{words.overdue}</Chip> : null}
        </span>
      );
    },
    from: (row) => (
      <Link href={meetingHref(row.meeting.id)} variant="standalone">
        {words.from(otherPerson(row.meeting, me).displayName, shortDate(row.meeting.scheduledOn, today))}
      </Link>
    ),
  };
  return actionColumnHeads(owner).map((head) => ({ ...head, cell: cells[head.id] ?? (() => null) }));
}
