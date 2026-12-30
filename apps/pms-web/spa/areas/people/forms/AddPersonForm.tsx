import type { WsPeopleDepartment } from '@pms/contracts/api';
import { Checkbox, DateInput, InlineMessage, TextField, toast } from '@pms/ui';
import { type FormEvent, type ReactNode, useState } from 'react';
import { PersonPicker, type PickedPerson } from '../../../shared/PersonPicker.tsx';
import { isBusinessDate } from '../../../format.ts';
import { MoreOptions } from '../../_kit/parts.tsx';
import { FieldPair, FormStack } from '../components/frames.tsx';
import { PEOPLE } from '../copy.ts';
import { refusalMessage } from '../errors.ts';
import { useAddPerson } from '../mutations.ts';
import { DepartmentSelect, EmploymentSelect, errorProp, FORM_ID, NONE, type EmploymentChoice } from './fields.tsx';
import { useReportPending } from './usePending.ts';

export interface AddPersonFormProps {
  departments: readonly WsPeopleDepartment[];
  onClose: () => void;
  onPending: (pending: boolean) => void;
}

/** The new person's fields. Required ones first; the rest behind "More options", which opens itself for a field with a message. */
export function AddPersonForm({ departments, onClose, onPending }: AddPersonFormProps): ReactNode {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('');
  const [code, setCode] = useState('');
  const [department, setDepartment] = useState(NONE);
  const [manager, setManager] = useState<PickedPerson | null>(null);
  const [type, setType] = useState<EmploymentChoice>('employee');
  const [joinedOn, setJoinedOn] = useState('');
  const [admin, setAdmin] = useState(false);
  const [shown, setShown] = useState(false);

  const save = useAddPerson((added) => {
    const sent = added.invitation.sendState;
    toast.success(PEOPLE.form.added(name.trim()), {
      description: added.canSignIn === false ? PEOPLE.form.addedNoAddress : sent === 'sent' ? PEOPLE.form.addedSent : sent === 'failed' ? PEOPLE.form.addedFailed : PEOPLE.form.addedNotSent,
    });
    onClose();
  });
  useReportPending(save.isPending, onPending);

  const own = {
    email: shown && !email.includes('@') ? PEOPLE.form.errors.email : undefined,
    name: shown && name.trim() === '' ? PEOPLE.form.errors.name : undefined,
    date: joinedOn !== '' && !isBusinessDate(joinedOn) ? PEOPLE.form.errors.date : undefined,
    code: code.trim().length > 40 ? PEOPLE.form.errors.companyCode : undefined,
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setShown(true);
    if (!email.includes('@') || name.trim() === '' || own.date !== undefined || own.code !== undefined) return;
    save.mutate({
      workEmail: email.trim(),
      displayName: name.trim(),
      ...(designation.trim() === '' ? {} : { designation: designation.trim() }),
      ...(code.trim() === '' ? {} : { companyCode: code.trim() }),
      ...(department === NONE ? {} : { departmentId: department }),
      ...(manager === null ? {} : { managerId: manager.id }),
      employmentType: type,
      ...(joinedOn === '' ? {} : { joinedOn }),
      isAdmin: admin,
    });
  };

  const message = refusalMessage(save.error);
  const moreErrors = [errorProp(save.error, 'designation'), errorProp(save.error, 'joinedOn', own.date), errorProp(save.error, 'companyCode', own.code)];
  return (
    <FormStack id={FORM_ID} onSubmit={submit}>
      <TextField label={PEOPLE.form.workEmail} description={PEOPLE.form.workEmailHelp} value={email} onChange={setEmail} isRequired autoFocus {...errorProp(save.error, 'workEmail', own.email)} />
      <TextField label={PEOPLE.form.name} value={name} onChange={setName} isRequired {...errorProp(save.error, 'displayName', own.name)} />
      <DepartmentSelect departments={departments} value={department} onChange={setDepartment} />
      <PersonPicker label={PEOPLE.form.manager} value={manager} onChange={setManager} {...errorProp(save.error, 'managerId')} />
      <MoreOptions label={PEOPLE.form.more} forceOpen={moreErrors.some((props) => props.errorMessage !== undefined)}>
        <TextField label={PEOPLE.form.designation} value={designation} onChange={setDesignation} {...moreErrors[0]} />
        <TextField label={PEOPLE.form.companyCode} description={PEOPLE.form.companyCodeHelp} value={code} onChange={setCode} {...moreErrors[2]} />
        <FieldPair>
          <EmploymentSelect value={type} onChange={setType} />
          <DateInput label={PEOPLE.form.joinedOn} description={PEOPLE.form.joinedOnHelp} value={joinedOn} onChange={setJoinedOn} {...moreErrors[1]} />
        </FieldPair>
        <Checkbox label={PEOPLE.form.admin} description={PEOPLE.form.adminHelp} isSelected={admin} onChange={setAdmin} />
      </MoreOptions>
      {message === null ? null : (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      )}
    </FormStack>
  );
}
