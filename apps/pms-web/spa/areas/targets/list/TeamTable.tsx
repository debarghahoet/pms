// The team table: one row for each person's target, with its achievement, status, figures and a menu of what the manager may
// do. A row opens the target's details in the drawer (a link to `?target=`); below 600 px each row is a stacked card.
import type { WsTarget } from '@pms/contracts/api';
import { DataTable, type DataTableColumn, Menu, type MenuAction } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate, istToday } from '../../../format.ts';
import { AchievementMeter } from '../components/AchievementMeter.tsx';
import { PersonCell } from '../components/PersonCell.tsx';
import { StatusChips } from '../components/StatusChips.tsx';
import { Figure, Muted, Name, Words } from '../components/text.tsx';
import { TARGETS } from '../copy.ts';
import { formatActual, takesEntries, targetsHref, type TargetsSearch, targetWords } from '../model.ts';
import { TEAM_COLUMNS } from './teamColumns.ts';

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
      <Words>
        <Name>{row.metricName}</Name>
        <Muted>{row.periodLabel}</Muted>
      </Words>
    ),
    achievement: (row) => <AchievementMeter target={row} />,
    status: (row) => <StatusChips target={row} />,
    actual: (row) => (
      <Words>
        <Figure>{formatActual(row)}</Figure>
        <Muted>{targetWords(row)}</Muted>
      </Words>
    ),
    last: (row) => <Figure>{row.lastEntryOn === null ? TARGETS.team.noEntries : formatDate(row.lastEntryOn, { dense: true })}</Figure>,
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
          variant="quiet"
          size="sm"
          align="end"
        />
      );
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
