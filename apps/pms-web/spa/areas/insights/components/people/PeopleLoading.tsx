import { DataTable } from '@pms/ui';
import type { ReactNode } from 'react';
import { INSIGHTS } from '../../copy.ts';
import { PEOPLE_SKELETON_COLUMNS } from './columnSpecs.ts';

/** The people table in its final boxes, with bars where the rows will be: while the read loads, and while the tab's code does. */
export function PeopleLoading(): ReactNode {
  return <DataTable caption={INSIGHTS.people.caption} columns={PEOPLE_SKELETON_COLUMNS} rows={[]} rowKey={() => ''} loading />;
}
