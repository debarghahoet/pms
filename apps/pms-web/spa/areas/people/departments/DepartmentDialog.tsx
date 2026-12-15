// The dialog that adds or edits a department (`?dept=new` or `?dept=<id>`). A dialog, not a drawer: a department is
// three fields.
import type { WsPeopleDepartment } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { useOverlayTarget } from '../../../shared/useOverlayTarget.ts';
import { DepartmentForm } from './DepartmentForm.tsx';

export interface DepartmentDialogProps {
  /** `new`, a department's id, or undefined while closed. */
  value: string | undefined;
  departments: readonly WsPeopleDepartment[];
  onClose: () => void;
}

export function DepartmentDialog({ value, departments, onClose }: DepartmentDialogProps): ReactNode {
  // the dialog stays mounted as it closes, with what it showed, so the kit's exit fade runs (a key that changed on close would remount it closed: a cut);
  // each opening starts from its own department's values
  const target = useOverlayTarget(value);
  if (target.shown === undefined) return null;
  const existing = target.shown === 'new' ? null : (departments.find((d) => d.id === target.shown) ?? null);
  const open = target.open && (value === 'new' || departments.some((d) => d.id === value));
  return <DepartmentForm key={`${String(target.key)}:${target.shown}`} open={open} existing={existing} departments={departments} onClose={onClose} />;
}
