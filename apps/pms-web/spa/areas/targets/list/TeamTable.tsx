// The team table: one row for each person's target, with its achievement, status, figures and a menu of what the manager may
// do. A row opens the target's details in the drawer (a link to `?target=`); below 600 px each row is a stacked card.
import type { WsTarget } from '@pms/contracts/api';
import { DataTable, type DataTableColumn, type DataTableEmpty, Icon, Menu, type MenuAction } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate, istToday } from '../../../format.ts';
import { AchievementMeter } from '../components/AchievementMeter.tsx';
import { PersonCell } from '../components/PersonCell.tsx';
import { PaceChip } from '../components/StatusChips.tsx';
import { Figure, Line, Muted, Name } from '../components/text.tsx';
import { TARGETS } from '../copy.ts';
import { formatActual, takesEntries, targetsHref, type TargetsSearch, targetWords } from '../model.ts';
import styles from './list.module.css';
import { TEAM_COLUMNS } from './teamColumns.ts';

export interface TeamTableProps {
  rows: readonly WsTarget[];
  search: TargetsSearch;
  viewOnly: boolean;
  /** Whether a target's period is the one the toolbar states: its row then leaves its own out (ui-standards 5.4). */
  isPeriod: (target: WsTarget) => boolean;
  /** Shown when there are no rows. */
  empty: DataTableEmpty;
  onAddEntry: (target: WsTarget) => void;
  onEdit: (target: WsTarget) => void;
  onArchive: (target: WsTarget) => void;
}

export function TeamTable({ rows, search, viewOnly, isPeriod, empty, onAddEntry, onEdit, onArchive }: TeamTableProps): ReactNode {
  const today = istToday();
  const cells: Record<string, (row: WsTarget) => ReactNode> = {
    // one line each: the designation is in the drawer the row opens. A period other than the toolbar's follows the metric on the same line
    person: (row) => <PersonCell name={row.subject.displayName} designation={null} />,
    target: (row) => (
      <Line>
        <Name>{row.metricName}</Name>
        {isPeriod(row) ? null : <Muted>{row.periodLabel}</Muted>}
      </Line>
    ),
    achievement: (row) => <AchievementMeter target={row} />,
    status: (row) => <PaceChip target={row} />,
    actual: (row) => (
      <Line>
        <Figure>{formatActual(row)}</Figure>
        <Muted>{targetWords(row)}</Muted>
      </Line>
    ),
    // an entry that is due is said here, in amber with the clock, as a card's footer says it: one line, so the row never grows
    last: (row) =>
      row.entryDue ? (
        <span className={styles.entryDue}>
          <Icon name="clock" size="sm" />
          {TARGETS.entryDue}
        </span>
      ) : (
        <Figure>{row.lastEntryOn === null ? TARGETS.team.noEntries : formatDate(row.lastEntryOn, { dense: true })}</Figure>
      ),
    actions: (row) => {
      const reason = viewOnly ? { disabledReason: TARGETS.viewOnly } : {};
      const items: MenuAction[] =
        row.state === 'archived'
          ? []
          : [
              // a target whose period has not started has nothing to enter yet
              ...(takesEntries(row, today) ? [{ id: 'entry', label: TARGETS.menu.addEntry, onAction: () => onAddEntry(row), ...reason }] : []),
              { id: 'edit', label: TARGETS.menu.edit, onAction: () => onEdit(row), ...reason },
              { id: 'archive', label: TARGETS.menu.archive, tone: 'danger', onAction: () => onArchive(row), ...reason },
            ];
      return items.length === 0 ? null : (
        <Menu
          label={TARGETS.team.rowActions}
          accessibleName={TARGETS.team.rowActionsLabel(row.subject.displayName, row.metricName)}
          items={items}
          kind="more"
          align="end"
        />
      );
    },
  };
  const titles: Record<string, (row: WsTarget) => string> = { person: (row) => row.subject.displayName, target: (row) => (isPeriod(row) ? row.metricName : `${row.metricName} ${row.periodLabel}`) };
  const columns: DataTableColumn<WsTarget>[] = TEAM_COLUMNS.map((column) => {
    const title = titles[column.id];
    return { ...column, cell: cells[column.id] ?? (() => null), ...(title === undefined ? {} : { title }) };
  });
  return (
    <DataTable
      flush
      caption={TARGETS.team.caption}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      rowHref={(row) => targetsHref(search, { target: row.id, do: undefined })}
      empty={empty}
    />
  );
}
