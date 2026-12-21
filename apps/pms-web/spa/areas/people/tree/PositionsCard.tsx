// The department's positions: its own names for roles, with the people in each. Edit and archive are in each row's one menu.
import type { PilotPosition } from '@pms/contracts/api';
import { Card, DataTable, type DataTableColumn, EmptyCard, Menu, type MenuAction, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { formatCount } from '../../../format.ts';
import { writeMessage } from '../../../shared/write.ts';
import { PEOPLE } from '../copy.ts';
import { useUpdatePosition } from '../mutations.ts';
import { ArchivePositionConfirm } from './ArchivePositionConfirm.tsx';

const W = PEOPLE.tree.positions;

export interface PositionsCardProps {
  /** The department's positions, archived ones too; undefined while they load. */
  positions: readonly PilotPosition[] | undefined;
  canManage: boolean;
  viewOnly: boolean;
  onEdit: (position: PilotPosition) => void;
  onAdd: () => void;
}

export function PositionsCard({ positions, canManage, viewOnly, onEdit, onAdd }: PositionsCardProps): ReactNode {
  const [archiving, setArchiving] = useState<PilotPosition | null>(null);
  const archive = useUpdatePosition((_data, vars) => {
    const position = (positions ?? []).find((candidate) => candidate.id === vars.id);
    toast.success(vars.archived === true ? PEOPLE.tree.toasts.positionArchived(position?.name ?? '') : PEOPLE.tree.toasts.positionRestored(position?.name ?? ''));
    setArchiving(null);
  });
  const restore = (position: PilotPosition): void =>
    archive.mutate({ id: position.id, version: position.version, archived: false }, { onError: (error) => { const words = writeMessage(error); if (words !== null) toast.error(words); } });
  const items = (position: PilotPosition): MenuAction[] => {
    const reason = viewOnly ? { disabledReason: PEOPLE.viewOnly } : {};
    return [
      { id: 'edit', label: W.edit, onAction: () => onEdit(position), ...reason },
      {
        id: 'archive',
        label: position.archived ? W.restore : W.archive,
        onAction: () => (position.archived ? restore(position) : setArchiving(position)),
        ...reason,
      },
    ];
  };
  const columns: readonly DataTableColumn<PilotPosition>[] = [
    { id: 'name', header: W.columns.name, width: '50%', cell: (position) => (position.archived ? `${position.name} · ${W.archived}` : position.name), title: (position) => position.name },
    { id: 'level', header: W.columns.level, align: 'end', cell: (position) => formatCount(position.tier) },
    { id: 'people', header: W.columns.people, align: 'end', cell: (position) => formatCount(position.assignedCount) },
    ...(canManage
      ? [{ id: 'actions', header: W.columns.actions, hideHeader: true, align: 'end', width: '48px', cell: (position: PilotPosition) => <Menu kind="more" size="sm" label={PEOPLE.tree.actions} accessibleName={W.actionsFor(position.name)} items={items(position)} align="end" /> } satisfies DataTableColumn<PilotPosition>]
      : []),
  ];
  if (positions !== undefined && positions.length === 0) return <EmptyCard kind="table" columns={columns} heading={W.heading} info={W.info} icon="clipboard" message={W.empty} {...(canManage ? { action: { label: PEOPLE.tree.addPosition, onPress: onAdd } } : {})} />;
  return (
    <Card as="section" fixed padding="sm" icon="clipboard" heading={W.heading} info={W.info}>
      <DataTable flush truncate caption={W.caption} columns={columns} rows={positions ?? []} rowKey={(position) => position.id} loading={positions === undefined} />
      <ArchivePositionConfirm position={archiving} isPending={archive.isPending} error={archive.error} onConfirm={(position) => archive.mutate({ id: position.id, version: position.version, archived: true })} onClose={() => { archive.reset(); setArchiving(null); }} />
    </Card>
  );
}
