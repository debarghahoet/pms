// The departments, for an admin: a table of them with their parent, head and people, and the button that adds one.
// Adding and editing are in the dialog (./DepartmentDialog.tsx), opened by the address (`?dept=new`, `?dept=<id>`).
import type { WsPeopleDepartment } from '@pms/contracts/api';
import { Button, DataTable, EmptyState, Toolbar } from '@pms/ui';
import type { ReactNode } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { ListBox, ViewStack } from '../components/frames.tsx';
import { PEOPLE } from '../copy.ts';
import { departmentColumns } from './columns.tsx';

export interface DepartmentsViewProps {
  departments: readonly WsPeopleDepartment[];
  /** The address of the directory filtered to a department. */
  peopleHref: (departmentId: string) => string;
  onAdd: () => void;
  onEdit: (id: string) => void;
}

export function DepartmentsView({ departments, peopleHref, onAdd, onEdit }: DepartmentsViewProps): ReactNode {
  const viewOnly = useViewOnly();
  const words = PEOPLE.departments;
  const write = viewOnlyProps(viewOnly);
  return (
    <ViewStack>
      <Toolbar
        aria-label={words.caption}
        end={
          <Button {...write} onPress={onAdd}>
            {words.add}
          </Button>
        }
      />
      <ListBox>
        <DataTable
          caption={words.caption}
          columns={departmentColumns({ peopleHref, onEdit, writeProps: write })}
          rows={departments}
          rowKey={(d) => d.id}
          empty={
            <EmptyState
              title={words.empty.title}
              headingLevel={2}
              reserveRows={5}
              action={
                <Button variant="primary" {...write} onPress={onAdd}>
                  {words.add}
                </Button>
              }
            >
              {words.empty.body}
            </EmptyState>
          }
        />
      </ListBox>
    </ViewStack>
  );
}
