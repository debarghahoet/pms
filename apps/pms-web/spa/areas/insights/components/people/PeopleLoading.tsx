import { Card, DataTable } from '@pms/ui';
import type { ReactNode } from 'react';
import { DashRow } from '../../../_kit/dash.tsx';
import { INSIGHTS } from '../../copy.ts';
import { PEOPLE_SKELETON_COLUMNS } from './columnSpecs.ts';

/** The people card in its final boxes, with bars where the rows will be: while the read loads, and while the tab's code does. */
export function PeopleLoading(): ReactNode {
  return (
    <DashRow height="chart" columns="1" tour="insights.list">
      <Card as="section" fixed padding="sm" icon="chart" heading={INSIGHTS.people.cardTitle} info={INSIGHTS.people.info}>
        <DataTable flush truncate density="regular" caption={INSIGHTS.people.caption} columns={PEOPLE_SKELETON_COLUMNS} rows={[]} rowKey={() => ''} loading />
      </Card>
    </DashRow>
  );
}
