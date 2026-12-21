// The org tree while it loads: the toolbar's department filter, and the tree's card with rows in the loaded rows' boxes (a head, its pods
// and their people) beside the positions card, then the Keka card. The route's skeleton and the lazy boundary both draw it, so it is in the
// eager bundle: keep it small. It reads nothing.
import type { WsPeopleDepartment } from '@pms/contracts/api';
import { Card, DataTable, type DataTableColumn, FilterSelect, SkeletonBar, Toolbar, useSkeleton } from '@pms/ui';
import type { ReactNode } from 'react';
import { Dash, DashRow } from '../../_kit/dash.tsx';
import { PEOPLE } from '../copy.ts';
import { defaultDepartment } from '../model.ts';
import styles from './orgTree.module.css';

const W = PEOPLE.tree;
const ROWS: readonly { level: number; name: `${number}%`; line: `${number}%` }[] = [
  { level: 1, name: '34%', line: '22%' },
  { level: 2, name: '28%', line: '36%' },
  { level: 3, name: '40%', line: '24%' },
  { level: 3, name: '32%', line: '28%' },
  { level: 2, name: '36%', line: '30%' },
  { level: 3, name: '30%', line: '26%' },
];

const POSITIONS: readonly DataTableColumn<never>[] = [
  { id: 'name', header: W.positions.columns.name, width: '50%', cell: () => null },
  { id: 'level', header: W.positions.columns.level, align: 'end', cell: () => null },
  { id: 'people', header: W.positions.columns.people, align: 'end', cell: () => null },
  // the loaded card's last column (the tree is for admins, who always have it): without it the Level and People headings would move on arrival
  { id: 'actions', header: W.positions.columns.actions, hideHeader: true, align: 'end', width: '48px', cell: () => null },
];
const KEKA: readonly DataTableColumn<never>[] = [
  { id: 'event', header: W.keka.columns.event, width: '50%', cell: () => null },
  { id: 'result', header: W.keka.columns.result, width: '25%', cell: () => null },
  { id: 'when', header: W.keka.columns.when, cell: () => null },
];

/** The tree's rows as bars. */
export function TreeRowsSkeleton(): ReactNode {
  const region = useSkeleton(true);
  return (
    <div className={styles.skeletonRows} role="status" aria-label={W.loading} {...region}>
      {ROWS.map((row, at) => (
        <div key={at} className={styles.skeletonRow} data-level={row.level}>
          <SkeletonBar width={row.name} />
          <SkeletonBar width={row.line} />
        </div>
      ))}
    </div>
  );
}

export interface OrgTreeSkeletonProps {
  /** The department filter's words, when the departments are known. */
  departments?: readonly WsPeopleDepartment[] | undefined;
  /** The department in the address, so the filter reads the same before and after the tree arrives. */
  selected?: string | undefined;
}

/** The whole view in its loading boxes: the same toolbar, rows and cards the loaded view has. */
export function OrgTreeSkeleton({ departments, selected }: OrgTreeSkeletonProps): ReactNode {
  const shown = departments?.find((candidate) => candidate.id === selected) ?? (departments === undefined ? undefined : defaultDepartment(departments));
  const first = shown?.name ?? '—';
  return (
    <Dash>
      <Toolbar aria-label={W.department} end={<FilterSelect label={W.department} allLabel={first} options={[]} value={undefined} onChange={() => undefined} />} />
      <DashRow height="chart" columns="2-1">
        <Card as="section" fixed padding="sm" icon="users" heading={W.label} info={W.treeInfo}>
          <TreeRowsSkeleton />
        </Card>
        <Card as="section" fixed padding="sm" icon="clipboard" heading={W.positions.heading} info={W.positions.info}>
          <DataTable flush truncate caption={W.positions.caption} columns={POSITIONS} rows={[]} rowKey={() => ''} loading />
        </Card>
      </DashRow>
      <DashRow height="panel" columns="1">
        <Card as="section" fixed padding="sm" icon="cycle" heading={W.keka.heading} info={W.keka.info}>
          <DataTable flush truncate caption={W.keka.caption} columns={KEKA} rows={[]} rowKey={() => ''} loading />
        </Card>
      </DashRow>
    </Dash>
  );
}
