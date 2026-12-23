// The org tree with no department yet: the same boxes a department has, so the first save from Keka moves nothing under them.
import { EmptyCard } from '@pms/ui';
import type { ReactNode } from 'react';
import { DashRow } from '../../_kit/dash.tsx';
import { PEOPLE } from '../copy.ts';
import { DepartmentToolbar } from './OrgTreeSkeleton.tsx';
import styles from './orgTree.module.css';

const W = PEOPLE.tree;
/** The positions table's shape, for its placeholder. */
const POSITION_SHAPE = [{ width: '50%' }, { align: 'end' }, { align: 'end' }] as const;

export function NoDepartments(): ReactNode {
  return (
    <>
      {/* there is nothing to filter yet: the toolbar keeps its height, unseen and out of reach */}
      <div className={styles.reserved}>
        <DepartmentToolbar />
      </div>
      <DashRow height="chart" columns="2-1">
        <EmptyCard kind="rows" heading={W.label} info={W.treeInfo} icon="users" message={W.noDepartments} />
        <EmptyCard kind="table" columns={POSITION_SHAPE} heading={W.positions.heading} info={W.positions.info} icon="clipboard" message={W.positions.empty} />
      </DashRow>
    </>
  );
}
