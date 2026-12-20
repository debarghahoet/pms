import type { PilotOrgMemberNode, PilotOrgUnitNode, WsPeopleDepartment } from '@pms/contracts/api';
import { Button, Card, EmptyState, Select, SelectItem, StatusChip, toast } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useMemo, useState } from 'react';
import { useWorkspace } from '../../../shared/workspace.ts';
import { PEOPLE } from '../copy.ts';
import { useResetOrgOverride } from '../mutations.ts';
import { pilotOrgTreeQuery } from '../queries.ts';
import { KekaEventsCard } from './KekaEventsCard.tsx';
import { AddPodDialog, AddPositionDialog } from './OrgTreeCreateDialogs.tsx';
import { AssignMemberDialog, SlashDialogs } from './OrgTreeDialogs.tsx';
import { OrgTreeNode } from './OrgTreeNode.tsx';
import styles from './orgTree.module.css';

export interface OrgTreeViewProps {
  departments: readonly WsPeopleDepartment[];
}

export function OrgTreeView({ departments }: OrgTreeViewProps): ReactNode {
  const words = PEOPLE.tree;
  const { api } = useWorkspace();
  const [selectedDeptId, setSelectedDeptId] = useState(departments[0]?.id ?? '');
  const activeDeptId = departments.some((d) => d.id === selectedDeptId) ? selectedDeptId : (departments[0]?.id ?? '');
  const [podOpen, setPodOpen] = useState(false);
  const [posOpen, setPosOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState<PilotOrgMemberNode | null>(null);
  const [slashTarget, setSlashTarget] = useState<PilotOrgMemberNode | null>(null);
  const [podToDelete, setPodToDelete] = useState<PilotOrgUnitNode | null>(null);

  const treeQuery = useQuery({ ...pilotOrgTreeQuery(api, activeDeptId), enabled: activeDeptId !== '' });
  const resetOverride = useResetOrgOverride((res) => void toast.success(words.overrideReset(res.appliedKeka)));
  const tree = treeQuery.data;

  const { childrenByManager, podById, memberById, roots, unassigned } = useMemo(() => {
    const cMap = new Map<string, PilotOrgMemberNode[]>();
    const pMap = new Map<string, PilotOrgUnitNode>();
    const mMap = new Map<string, PilotOrgMemberNode>();
    if (!tree) return { childrenByManager: cMap, podById: pMap, memberById: mMap, roots: [] as PilotOrgMemberNode[], unassigned: [] as PilotOrgMemberNode[] };
    for (const p of tree.pods) pMap.set(p.id, p);
    for (const m of tree.members) mMap.set(m.personId, m);
    const unassignedSet = new Set(tree.unassignedIds);
    const rootList: PilotOrgMemberNode[] = [];
    const unassignedList: PilotOrgMemberNode[] = [];
    for (const m of tree.members) {
      if (m.isDepartmentHead) rootList.push(m);
      else if (unassignedSet.has(m.personId)) unassignedList.push(m);
      else if (m.managerId !== null) {
        const list = cMap.get(m.managerId) ?? [];
        list.push(m);
        cMap.set(m.managerId, list);
      }
    }
    return { childrenByManager: cMap, podById: pMap, memberById: mMap, roots: rootList, unassigned: unassignedList };
  }, [tree]);

  if (departments.length === 0) return <EmptyState title={words.noDepartments} placeholder={false} />;
  const deptItems = departments.map((d) => ({ id: d.id, label: d.name }));
  const slashParentName = slashTarget?.managerId ? (memberById.get(slashTarget.managerId)?.displayName ?? words.slashDialog.previousParent) : null;

  return (
    <div className={styles.stack}>
      <div className={styles.toolbar}>
        <Select label={words.selectDepartment} items={deptItems} value={activeDeptId} onChange={(k) => setSelectedDeptId(String(k ?? ''))}>
          {(item) => <SelectItem id={item.id}>{item.label}</SelectItem>}
        </Select>
        <div className={styles.toolbarActions}>
          <Button variant="secondary" onPress={() => setPodOpen(true)}>{words.addPod}</Button>
          <Button variant="secondary" onPress={() => setPosOpen(true)}>{words.addPosition}</Button>
        </div>
      </div>

      {treeQuery.isLoading ? <p className={styles.nodeSub}>{words.loading}</p> : null}
      {treeQuery.isError ? <p className={styles.nodeSub}>{words.failed}</p> : null}

      {tree ? (
        <>
          <div className={styles.metaRow}>
            {tree.companyRoot ? <StatusChip>{words.companyRoot(tree.companyRoot.name)}</StatusChip> : null}
            <StatusChip family="progress">{tree.department.head ? tree.department.head.displayName : words.noHead}</StatusChip>
          </div>
          <div className={styles.grid}>
            <Card heading={words.podsHeading}>
              {tree.pods.length === 0 ? <p className={styles.nodeSub}>{words.noPods}</p> : (
                <div className={styles.itemList}>
                  {tree.pods.map((p) => (
                    <div key={p.id} className={styles.itemRow}>
                      <div className={styles.nodeInfo}>
                        <span className={styles.nodeName}>{p.name}</span>
                        <span className={styles.nodeSub}>{p.head ? p.head.displayName : words.noHead}</span>
                      </div>
                      <Button variant="quiet" onPress={() => setPodToDelete(p)}>{words.slashPod}</Button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
            <Card heading={words.positionsHeading}>
              {tree.positions.length === 0 ? <p className={styles.nodeSub}>{words.noPositions}</p> : (
                <div className={styles.itemList}>
                  {tree.positions.map((pos) => (
                    <div key={pos.id} className={styles.itemRow}>
                      <span className={styles.nodeName}>{pos.name}</span>
                      <StatusChip>{words.tierLabel(pos.tier)}</StatusChip>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <div className={styles.stack}>
            {roots.map((m) => (
              <OrgTreeNode key={m.personId} member={m} childrenByManager={childrenByManager} podById={podById} canManage={tree.canManage} onAssign={setAssignTarget} onSlash={setSlashTarget} onResetOverride={(personId, field, applyKeka) => resetOverride.mutate({ personId, field, applyKeka })} />
            ))}
          </div>

          {unassigned.length > 0 ? (
            <Card heading={words.unassignedTitle}>
              <div className={styles.stack}>
                <p className={styles.nodeSub}>{words.unassignedNote}</p>
                {unassigned.map((m) => (
                  <OrgTreeNode key={m.personId} member={m} childrenByManager={childrenByManager} podById={podById} canManage={tree.canManage} onAssign={setAssignTarget} onSlash={setSlashTarget} onResetOverride={(personId, field, applyKeka) => resetOverride.mutate({ personId, field, applyKeka })} />
                ))}
              </div>
            </Card>
          ) : null}

          <KekaEventsCard />
          <AddPodDialog open={podOpen} departmentId={activeDeptId} onClose={() => setPodOpen(false)} />
          <AddPositionDialog open={posOpen} departmentId={activeDeptId} onClose={() => setPosOpen(false)} />
          <AssignMemberDialog key={assignTarget?.personId ?? 'none'} member={assignTarget} members={tree.members} pods={tree.pods} positions={tree.positions} onClose={() => setAssignTarget(null)} />
          <SlashDialogs member={slashTarget} parentName={slashParentName} pod={podToDelete} onCloseMember={() => setSlashTarget(null)} onClosePod={() => setPodToDelete(null)} />
        </>
      ) : null}
    </div>
  );
}
