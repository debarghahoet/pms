import type { WsPeopleAdminRow, WsPeopleDepartment } from '@pms/contracts/api';
import { DateInput, InlineMessage, TextField, toast } from '@pms/ui';
import { type FormEvent, type ReactNode, useState } from 'react';
import { PersonPicker, type PickedPerson } from '../../../shared/PersonPicker.tsx';
import { isBusinessDate } from '../../../format.ts';
import { FieldPair, FormStack } from '../components/frames.tsx';
import { Note } from '../components/text.tsx';
import { PRODUCT } from '../../../routing/product.ts';
import { PEOPLE } from '../copy.ts';
import { refusalMessage } from '../errors.ts';
import { useUpdatePerson } from '../mutations.ts';
import { DepartmentSelect, EmploymentSelect, employmentOf, errorProp, FORM_ID, NONE, type EmploymentChoice } from './fields.tsx';
import { changedFields } from './changes.ts';
import { useReportPending } from './usePending.ts';

/** The server's shape for an address (provision.ts), so the field says so before a save. */
const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface EditPersonFormProps {
  person: WsPeopleAdminRow;
  departments: readonly WsPeopleDepartment[];
  onClose: () => void;
  onPending: (pending: boolean) => void;
}

/** The person's fields, as they stand; only what was changed is sent. */
export function EditPersonForm({ person, departments, onClose, onPending }: EditPersonFormProps): ReactNode {
  const [name, setName] = useState(person.displayName);
  const [email, setEmail] = useState(person.workEmail);
  const [designation, setDesignation] = useState(person.designation ?? '');
  const [code, setCode] = useState(person.companyCode ?? '');
  const [department, setDepartment] = useState(person.department?.id ?? NONE);
  const [manager, setManager] = useState<PickedPerson | null>(person.manager === null ? null : { id: person.manager.id, displayName: person.manager.displayName });
  const [type, setType] = useState<EmploymentChoice>(employmentOf(person.employmentType));
  const [joinedOn, setJoinedOn] = useState(person.joinedOn ?? '');
  const [shown, setShown] = useState(false);

  const save = useUpdatePerson(person.id, () => {
    toast.success(PEOPLE.form.saved(name.trim()));
    onClose();
  });
  useReportPending(save.isPending, onPending);

  // an address left as it stands is not judged
  const badEmail = email !== person.workEmail && !ADDRESS.test(email.trim());
  const own = {
    email: shown && badEmail ? PEOPLE.form.errors.email : undefined,
    name: shown && name.trim() === '' ? PEOPLE.form.errors.name : undefined,
    date: joinedOn !== '' && !isBusinessDate(joinedOn) ? PEOPLE.form.errors.date : undefined,
    code: code.trim().length > 40 ? PEOPLE.form.errors.companyCode : undefined,
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setShown(true);
    if (badEmail || name.trim() === '' || own.date !== undefined || own.code !== undefined) return;
    const changed = changedFields(person, { email, name, companyCode: code, designation, department, managerId: manager?.id ?? null, type, joinedOn });
    if (Object.keys(changed).length === 0) {
      toast.info(PEOPLE.form.nothing);
      onClose();
      return;
    }
    save.mutate(changed);
  };

  const message = refusalMessage(save.error);
  return (
    <FormStack id={FORM_ID} onSubmit={submit}>
      {/* the pilot's address can be fixed until their first sign-in; afterwards it is shown with why it can't */}
      {PRODUCT === 'pilot' && person.signedInBefore !== true ? (
        <TextField label={PEOPLE.form.workEmail} description={PEOPLE.form.workEmailBeforeSignIn} value={email} onChange={setEmail} {...errorProp(save.error, 'workEmail', own.email)} />
      ) : (
        <Note>{PRODUCT === 'pilot' ? PEOPLE.form.workEmailFixed(person.workEmail) : PEOPLE.form.workEmailLine(person.workEmail)}</Note>
      )}
      <TextField label={PEOPLE.form.name} value={name} onChange={setName} isRequired autoFocus {...errorProp(save.error, 'displayName', own.name)} />
      <TextField label={PEOPLE.form.companyCode} description={PEOPLE.form.companyCodeHelp} value={code} onChange={setCode} {...errorProp(save.error, 'companyCode', own.code)} />
      <FieldPair>
        <TextField label={PEOPLE.form.designation} value={designation} onChange={setDesignation} {...errorProp(save.error, 'designation')} />
        <DepartmentSelect departments={departments} value={department} onChange={setDepartment} />
      </FieldPair>
      <PersonPicker label={PEOPLE.form.manager} value={manager} onChange={setManager} excludeIds={[person.id]} {...errorProp(save.error, 'managerId')} />
      <FieldPair>
        <EmploymentSelect value={type} onChange={setType} />
        <DateInput label={PEOPLE.form.joinedOn} value={joinedOn} onChange={setJoinedOn} {...errorProp(save.error, 'joinedOn', own.date)} />
      </FieldPair>
      {message === null ? null : (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      )}
    </FormStack>
  );
}
