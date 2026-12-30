import type { WsPeopleAdminRow, WsPeopleUpdate } from '@pms/contracts/api';
import { NONE, type EmploymentChoice } from './fields.tsx';

export interface EditValues {
  /** Changed only in the pilot, before the first sign-in; elsewhere it stays the person's own. */
  email: string;
  name: string;
  companyCode: string;
  designation: string;
  /** A department's id, or `NONE`. */
  department: string;
  managerId: string | null;
  type: EmploymentChoice;
  joinedOn: string;
}

/** Only what differs from the person as they were read: a field left out stays as it is. */
export function changedFields(person: WsPeopleAdminRow, values: EditValues): WsPeopleUpdate {
  const designation = values.designation.trim();
  const companyCode = values.companyCode.trim();
  const departmentId = values.department === NONE ? null : values.department;
  const email = values.email.trim().toLowerCase();
  return {
    ...(email === person.workEmail ? {} : { workEmail: email }),
    ...(values.name.trim() === person.displayName ? {} : { displayName: values.name.trim() }),
    ...(companyCode === (person.companyCode ?? '') ? {} : { companyCode: companyCode === '' ? null : companyCode }),
    ...(designation === (person.designation ?? '') ? {} : { designation: designation === '' ? null : designation }),
    ...(departmentId === (person.department?.id ?? null) ? {} : { departmentId }),
    ...(values.managerId === (person.manager?.id ?? null) ? {} : { managerId: values.managerId }),
    ...(values.type === person.employmentType ? {} : { employmentType: values.type }),
    ...(values.joinedOn === '' || values.joinedOn === person.joinedOn ? {} : { joinedOn: values.joinedOn }),
  };
}
