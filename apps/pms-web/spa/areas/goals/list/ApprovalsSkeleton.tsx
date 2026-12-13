// The approvals card while it loads: its heading and its table's columns, with bars where the rows will be. The Team tab's
// skeleton and the lazy boundary around the section both stand it in the place of the loaded card, so nothing moves.
import { Card, DataTable } from '@pms/ui';
import type { ReactNode } from 'react';
import { DashRow } from '../../_kit/dash.tsx';
import { GOALS } from '../copy.ts';
import { APPROVAL_COLUMNS } from './columns.ts';

export function ApprovalsSkeleton(): ReactNode {
  return (
    <DashRow height="panel" columns="1">
      <Card as="section" fixed icon="clipboard" heading={GOALS.approvals.title}>
        <DataTable flush caption={GOALS.tableCaption.approvals} columns={APPROVAL_COLUMNS.map((column) => ({ ...column, cell: () => null }))} rows={[]} rowKey={() => ''} loading />
      </Card>
    </DashRow>
  );
}
