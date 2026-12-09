// The dialog that adds or edits a department (`?dept=new` or `?dept=<id>`). A dialog, not a drawer: a department is
// three fields.
import type { WsPeopleDepartment } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { DepartmentForm } from './DepartmentForm.tsx';

export interface DepartmentDialogProps {
  /** `new`, a department's id, or undefined while closed. */
  value: string | undefined;
  departments: readonly WsPeopleDepartment[];
  onClose: () => void;
}

export function DepartmentDialog({ value, departments, onClose }: DepartmentDialogProps): ReactNode {
  const existing = value === undefined || value === 'new' ? null : (departments.find((d) => d.id === value) ?? null);
  const open = value !== undefined && (value === 'new' || existing !== null);
  // keyed by the address, so each department's dialog starts from its own values
  return <DepartmentForm key={value ?? 'closed'} open={open} existing={existing} departments={departments} onClose={onClose} />;
}
