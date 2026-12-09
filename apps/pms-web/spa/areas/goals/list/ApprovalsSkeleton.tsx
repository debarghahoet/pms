// The approvals section while it loads: its heading and its table's columns, with bars where the rows will be. The Team tab's
// skeleton and the lazy boundary around the section both stand it in the place of the loaded section, so nothing moves.
import { DataTable } from '@pms/ui';
import type { ReactNode } from 'react';
import { Section } from '../../../shared/layout.tsx';
import { GOALS } from '../copy.ts';
import { APPROVAL_COLUMNS } from './columns.ts';

export function ApprovalsSkeleton(): ReactNode {
  return (
    <Section title={GOALS.approvals.title} note={GOALS.approvals.note}>
      <DataTable caption={GOALS.tableCaption.approvals} columns={APPROVAL_COLUMNS.map((column) => ({ ...column, cell: () => null }))} rows={[]} rowKey={() => ''} loading />
    </Section>
  );
}
