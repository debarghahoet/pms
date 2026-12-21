// The pilot's org tree (`?view=tree`): one department at a time, as a tree. The department head is the root, then the pods (each with its
// head), then the people. Beside it the department's positions; under it the latest Keka updates. A line changed here is kept over Keka's.
// The department is in the address (`?dept=`, none for the first); the drawers have keys of their own (`pod`, `position`, `assign`).
import type { PilotOrgMemberNode, PilotOrgUnitNode, PilotPosition, WsPeopleDepartment } from '@pms/contracts/api';
import { Card, cx, EmptyCard, EmptyState, type FilterOption, FilterSelect, Toolbar, toast, Tree } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useMemo, useState } from 'react';
import { useSearchOverlay } from '../../../shared/overlay.ts';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { writeMessage } from '../../../shared/write.ts';
import { Dash, DashRow } from '../../_kit/dash.tsx';
import { PEOPLE } from '../copy.ts';
import { defaultDepartment, hrefWith, type PeopleSearch } from '../model.ts';
import { useResetOrgOverride } from '../mutations.ts';
import { pilotOrgTreeQuery, pilotPositionsQuery } from '../queries.ts';
import { AssignDrawer } from './AssignDrawer.tsx';
import { KekaEventsCard } from './KekaEventsCard.tsx';
import { treeRows } from './orgRows.tsx';
import styles from './orgTree.module.css';
import { OrgTreeSkeleton } from './OrgTreeSkeleton.tsx';
import { PodDrawer } from './PodDrawer.tsx';
import { PositionDrawer } from './PositionDrawer.tsx';
import { PositionsCard } from './PositionsCard.tsx';
import { RemovePodConfirm } from './RemovePodConfirm.tsx';
import { DeactivateConfirm } from './TreeConfirms.tsx';
import { buildOrgTree, namesOf, parentKeys } from './treeModel.ts';

const W = PEOPLE.tree;

export interface OrgTreeViewProps {
  departments: readonly WsPeopleDepartment[];
  search: PeopleSearch;
  setSearch: (patch: Partial<PeopleSearch>) => void;
}

export function OrgTreeView({ departments, search, setSearch }: OrgTreeViewProps): ReactNode {
  const { api, session } = useWorkspace();
  const viewOnly = useViewOnly();
  // the department in the address, or the one with the most people: an id that is none of them reads as that one
  const first = defaultDepartment(departments);
  const department = departments.find((candidate) => candidate.id === search.dept) ?? first;
  const departmentId = department?.id ?? '';

  const query = useQuery({ ...pilotOrgTreeQuery(api, departmentId), enabled: departmentId !== '' });
  const tree = query.data;
  // the last department's tree stays on screen while the next loads (keepPreviousData): nothing is written to it, so a drawer waits for the right one
  const fresh = tree !== undefined && tree.department.id === departmentId;
  const positionsQuery = useQuery({ ...pilotPositionsQuery(api, departmentId), enabled: departmentId !== '' && fresh });
  // the list with archived positions, so one can be restored; if it cannot be read, the tree's own (active ones)
  const positions = positionsQuery.data?.items.filter((item) => item.departmentId === departmentId) ?? (positionsQuery.isError && fresh ? tree.positions : undefined);
  const pod = useSearchOverlay('pod');
  const position = useSearchOverlay('position');
  const assign = useSearchOverlay('assign');
  const [deactivating, setDeactivating] = useState<PilotOrgMemberNode | null>(null);
  const [removing, setRemoving] = useState<PilotOrgUnitNode | null>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());

  const reset = useResetOrgOverride((result) => void toast.success(W.toasts.overrideReset(result.appliedKeka)));

  const nodes = useMemo(() => (tree === undefined ? [] : buildOrgTree(tree)), [tree]);
  const expanded = useMemo(() => new Set(parentKeys(nodes).filter((key) => !collapsed.has(key))), [nodes, collapsed]);
  const members = useMemo(() => new Map((tree?.members ?? []).map((m) => [m.personId, m])), [tree]);
  const names = useMemo(() => namesOf(tree), [tree]);
  const personHref = (id: string): string => hrefWith(search, { person: id, edit: undefined, add: undefined, pod: undefined, position: undefined, assign: undefined });
  const rows =
    tree === undefined
      ? []
      : treeRows(nodes, {
          canManage: tree.canManage,
          viewOnly,
          selfId: session.person.id,
          members,
          names,
          personHref,
          onAssign: (member) => assign.open(member.personId),
          onDeactivate: setDeactivating,
          onReset: (member, field, applyKeka) =>
            reset.mutate(
              { personId: member.personId, field, applyKeka },
              {
                onError: (error) => {
                  const words = writeMessage(error);
                  if (words !== null) toast.error(words);
                },
              },
            ),
          onEditPod: (target) => pod.open(target.id),
          onRemovePod: setRemoving,
        });

  if (departments.length === 0 || first === undefined) return <EmptyState title={W.noDepartments} placeholder={false} />;

  // the default department is the filter's own choice ("All" is the first row of a FilterSelect, so it carries that name)
  const options: FilterOption[] = departments.filter((candidate) => candidate !== first).map((candidate) => ({ id: candidate.id, name: candidate.name }));
  const filter = (
    <FilterSelect
      label={W.department}
      allLabel={first.name}
      options={options}
      value={department === first ? undefined : department?.id}
      onChange={(id) => setSearch({ dept: id })}
      labels={{ search: W.searchDepartments, noMatches: W.noDepartmentMatch }}
    />
  );

  if (tree === undefined && query.isError) {
    return (
      <Dash>
        <Toolbar aria-label={W.department} end={filter} />
        <DashRow height="chart" columns="1">
          <EmptyCard kind="rows" heading={W.label} info={W.treeInfo} icon="users" message={W.failed} action={{ label: PEOPLE.tryAgain, onPress: () => void query.refetch() }} />
        </DashRow>
      </Dash>
    );
  }
  if (tree === undefined) return <OrgTreeSkeleton departments={departments} selected={search.dept} />;

  return (
    <Dash>
      <Toolbar aria-label={W.department} end={filter} />
      <DashRow height="chart" columns="2-1">
        <Card as="section" fixed padding="sm" icon="users" heading={W.label} info={W.treeInfo}>
          <Tree
            label={W.treeLabel}
            lines={2}
            nodes={rows}
            expandedKeys={expanded}
            onExpandedChange={(next) => setCollapsed(new Set(parentKeys(nodes).filter((key) => !next.has(key))))}
            className={cx(styles.tree)}
          />
        </Card>
        <PositionsCard
          positions={fresh ? positions : undefined}
          canManage={tree.canManage}
          viewOnly={viewOnly}
          onEdit={(target: PilotPosition) => position.open(target.id)}
          onAdd={() => position.open('new')}
        />
      </DashRow>
      <KekaEventsCard />
      <PodDrawer isOpen={fresh && pod.value !== undefined} value={pod.value} tree={tree} onClose={pod.close} />
      <PositionDrawer isOpen={fresh && position.value !== undefined} value={position.value} tree={tree} positions={positions} onClose={position.close} />
      <AssignDrawer isOpen={fresh && assign.value !== undefined} value={assign.value} tree={tree} onClose={assign.close} />
      <DeactivateConfirm member={deactivating} tree={tree} onClose={() => setDeactivating(null)} />
      <RemovePodConfirm pod={removing} tree={tree} onClose={() => setRemoving(null)} />
    </Dash>
  );
}
