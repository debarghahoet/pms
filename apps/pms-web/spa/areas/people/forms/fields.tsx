// What the add and edit forms share: the choices of a select, a field's error, and the fields that are the same in both.
import type { WsPeopleDepartment } from '@pms/contracts/api';
import { ComboBox, type ComboBoxItem, Select, SelectItem } from '@pms/ui';
import { type ReactNode, useMemo } from 'react';
import { invalidFields } from '../../../shared/write.ts';
import { PEOPLE, refusalText } from '../copy.ts';
import { refusalOf } from '../errors.ts';
import type { Choice } from '../model.ts';

/** The id the drawers' footers name as their form. Only one is open at a time. */
export const FORM_ID = 'people-form';

/** The id for "none" in a select, which has no empty choice of its own. */
export const NONE = 'none';

export const TYPES = ['employee', 'intern', 'contract'] as const;
export type EmploymentChoice = (typeof TYPES)[number];

const typeOptions: Choice[] = TYPES.map((id) => ({ id, name: PEOPLE.form.types[id] }));

export const employmentOf = (key: unknown): EmploymentChoice => TYPES.find((type) => type === key) ?? 'employee';

/** The error to show on a field: the form's own check, or what the API refused about it, in words. */
function fieldError(error: unknown, field: string, own: string | undefined): string | undefined {
  if (own !== undefined) return own;
  if (!invalidFields(error).includes(field)) return undefined;
  const reason = refusalOf(error);
  return (reason === null ? null : refusalText(reason)) ?? PEOPLE.actions.failed;
}

/** The `errorMessage` prop for a field, or nothing: spread it onto the field. */
export const errorProp = (error: unknown, field: string, own?: string): { errorMessage?: string } => {
  const message = fieldError(error, field, own);
  return message === undefined ? {} : { errorMessage: message };
};

export interface DepartmentSelectProps {
  departments: readonly WsPeopleDepartment[];
  value: string;
  onChange: (id: string) => void;
}

/** The department, or none: one item picked from data, so a searchable ComboBox however many departments there are. Clearing it means none. */
export function DepartmentSelect({ departments, value, onChange }: DepartmentSelectProps): ReactNode {
  const items = useMemo<ComboBoxItem[]>(() => [{ id: NONE, label: PEOPLE.form.none }, ...departments.map((d) => ({ id: d.id, label: d.name }))], [departments]);
  return <ComboBox label={PEOPLE.form.department} items={items} selectedKey={value} onSelectionChange={(key) => onChange(key ?? NONE)} emptyText={PEOPLE.form.departmentNoMatch} />;
}

/** The employment type. */
export function EmploymentSelect({ value, onChange }: { value: EmploymentChoice; onChange: (type: EmploymentChoice) => void }): ReactNode {
  return (
    <Select<Choice> label={PEOPLE.form.employmentType} items={typeOptions} value={value} onChange={(key) => key !== null && onChange(employmentOf(key))}>
      {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
    </Select>
  );
}
