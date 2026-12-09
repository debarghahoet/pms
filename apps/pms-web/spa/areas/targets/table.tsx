// The team table: one row for each person's target, with its achievement, status, figures and a menu of what the manager may
// do. A row opens the target's details in the drawer (a link to `?target=`); below 600 px each row is a stacked card.
import type { WsTarget } from '@pms/contracts/api';
import { DataTable, type DataTableColumn, Menu, type MenuAction } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate, istToday } from '../../format.ts';
import { AchievementMeter, StatusChips } from './card.tsx';
import { TARGETS } from './copy.ts';
import { formatActual, formatValue, takesEntries, targetsHref, type TargetsSearch } from './model.ts';
import { PersonCell, TEAM_COLUMNS } from './parts.tsx';
import styles from './targets.module.css';

export interface TeamTableProps {
  rows: readonly WsTarget[];
  search: TargetsSearch;
  viewOnly: boolean;
  /** Shown when there are no rows. */
  empty: ReactNode;
  onAddEntry: (target: WsTarget) => void;
  onEdit: (target: WsTarget) => void;
  onArchive: (target: WsTarget) => void;
}

export function TeamTable({ rows, search, viewOnly, empty, onAddEntry, onEdit, onArchive }: TeamTableProps): ReactNode {
  const today = istToday();
  const cells: Record<string, (row: WsTarget) => ReactNode> = {
    person: (row) => <PersonCell name={row.subject.displayName} designation={row.subject.designation} />,
    target: (row) => (
      <span className={styles.words}>
        <span className={styles.name}>{row.metricName}</span>
        <span className={styles.muted}>{row.periodLabel}</span>
      </span>
    ),
    achievement: (row) => <AchievementMeter target={row} />,
    status: (row) => <StatusChips target={row} />,
    actual: (row) => (
      <span className={styles.words}>
        <span className={styles.numbers}>{formatActual(row)}</span>
        <span className={styles.muted}>{TARGETS.card.of(formatValue(row.unit, row.targetValue))}</span>
      </span>
    ),
    last: (row) => <span className={styles.numbers}>{row.lastEntryOn === null ? TARGETS.team.noEntries : formatDate(row.lastEntryOn, { dense: true })}</span>,
    actions: (row) => {
      const reason = viewOnly ? TARGETS.viewOnly : undefined;
      const items: MenuAction[] =
        row.state === 'archived'
          ? []
          : [
              // a target whose period has not started has nothing to enter yet
              ...(takesEntries(row, today) ? [{ id: 'entry', label: TARGETS.menu.addEntry, onAction: () => onAddEntry(row), ...(reason ? { disabledReason: reason } : {}) }] : []),
              { id: 'edit', label: TARGETS.menu.edit, onAction: () => onEdit(row), ...(reason ? { disabledReason: reason } : {}) },
              { id: 'archive', label: TARGETS.menu.archive, tone: 'danger', onAction: () => onArchive(row), ...(reason ? { disabledReason: reason } : {}) },
            ];
      return items.length === 0 ? null : <Menu label={TARGETS.team.rowActions} items={items} variant="quiet" size="sm" align="end" />;
    },
  };
  const columns: DataTableColumn<WsTarget>[] = TEAM_COLUMNS.map((column) => ({ ...column, cell: cells[column.id] ?? (() => null) }));
  return (
    <DataTable
      caption={TARGETS.team.caption}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      rowHref={(row) => targetsHref(search, { target: row.id, do: undefined })}
      density="control"
      empty={empty}
    />
  );
}
