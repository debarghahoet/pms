// Add a person, and edit one: a drawer each, over the list, with an address (`?add=one`, `?edit=<id>`). A form of eight
// fields at most, so a drawer and not a page of its own; the footer holds the one primary button, which submits the
// form by its id. A refusal sits beside the button and on the field it names, and what was typed stays.
import { WS_PEOPLE_ENDPOINTS, type WsPeopleAdd, type WsPeopleAdminRow, type WsPeopleDepartment, type WsPeopleUpdate } from '@pms/contracts/api';
import { Button, Checkbox, DateInput, Drawer, InlineMessage, Select, SelectItem, SkeletonBar, TextField, toast } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from 'react';
import { MoreOptions } from '../_kit/parts.tsx';
import { PersonPicker, type PickedPerson } from '../../shared/PersonPicker.tsx';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { invalidFields, useWrite } from '../../shared/write.ts';
import { isBusinessDate } from '../../format.ts';
import { PEOPLE, refusalText } from './copy.ts';
import { refusalMessage, refusalOf } from './errors.ts';
import { PEOPLE_READS, personAdminQuery } from './queries.ts';
import styles from './people.module.css';

const FORM_ID = 'people-form';
const NONE = 'none';
const TYPES = ['employee', 'intern', 'contract'] as const;
type EmploymentChoice = (typeof TYPES)[number];

type Option = { readonly id: string; readonly name: string };

const departmentOptions = (departments: readonly WsPeopleDepartment[]): Option[] => [{ id: NONE, name: PEOPLE.form.none }, ...departments.map((d) => ({ id: d.id, name: d.name }))];
const typeOptions: Option[] = TYPES.map((id) => ({ id, name: PEOPLE.form.types[id] }));

/** The error to show on a field: what the API refused about it, in words, or the form's own check. */
function fieldError(error: unknown, field: string, own: string | undefined): string | undefined {
  if (own !== undefined) return own;
  if (!invalidFields(error).includes(field)) return undefined;
  const reason = refusalOf(error);
  return (reason === null ? null : refusalText(reason)) ?? PEOPLE.actions.failed;
}

/** The `errorMessage` prop for a field, or nothing: spread it onto the field. */
const errorProp = (error: unknown, field: string, own?: string): { errorMessage?: string } => {
  const message = fieldError(error, field, own);
  return message === undefined ? {} : { errorMessage: message };
};

export interface PersonFormProps {
  departments: readonly WsPeopleDepartment[];
  /** Closes the drawer: the page's address does it (Back, or the same entry without the key). */
  onClose: () => void;
}

// ---------------------------------------------------------------------------------------------------------------
// Add

export function AddPersonDrawer({ isOpen, departments, onClose }: PersonFormProps & { isOpen: boolean }): ReactNode {
  const [pending, setPending] = useState(false);
  const viewOnly = useViewOnly();
  const onPending = useCallback((next: boolean) => setPending(next), []);
  return (
    <Drawer
      title={PEOPLE.form.addTitle}
      description={PEOPLE.form.addHelp}
      size="lg"
      isOpen={isOpen}
      onOpenChange={(open) => !open && onClose()}
      isDismissable={!pending}
      isKeyboardDismissDisabled={pending}
      footer={
        <>
          <Button slot="close">{PEOPLE.cancel}</Button>
          <Button variant="primary" type="submit" form={FORM_ID} isPending={pending} pendingLabel={PEOPLE.form.adding} {...viewOnlyProps(viewOnly)}>
            {PEOPLE.form.add}
          </Button>
        </>
      }
    >
      {isOpen ? <AddForm departments={departments} onClose={onClose} onPending={onPending} /> : null}
    </Drawer>
  );
}

function AddForm({ departments, onClose, onPending }: PersonFormProps & { onPending: (pending: boolean) => void }): ReactNode {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('');
  const [department, setDepartment] = useState(NONE);
  const [manager, setManager] = useState<PickedPerson | null>(null);
  const [type, setType] = useState<EmploymentChoice>('employee');
  const [joinedOn, setJoinedOn] = useState('');
  const [admin, setAdmin] = useState(false);
  const [shown, setShown] = useState(false);

  const save = useWrite(
    (api, body: WsPeopleAdd, idempotencyKey) =>
      api.request(WS_PEOPLE_ENDPOINTS['API-305'], { body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: PEOPLE_READS,
      onDone: (added) => {
        const sent = added.invitation.sendState;
        toast.success(PEOPLE.form.added(name.trim()), {
          description: sent === 'sent' ? PEOPLE.form.addedSent : sent === 'failed' ? PEOPLE.form.addedFailed : PEOPLE.form.addedNotSent,
        });
        onClose();
      },
    },
  );
  useEffect(() => {
    onPending(save.isPending);
    return () => onPending(false);
  }, [save.isPending, onPending]);

  const own = {
    email: shown && !email.includes('@') ? PEOPLE.form.errors.email : undefined,
    name: shown && name.trim() === '' ? PEOPLE.form.errors.name : undefined,
    date: joinedOn !== '' && !isBusinessDate(joinedOn) ? PEOPLE.form.errors.date : undefined,
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setShown(true);
    if (!email.includes('@') || name.trim() === '' || own.date !== undefined) return;
    save.mutate({
      workEmail: email.trim(),
      displayName: name.trim(),
      ...(designation.trim() === '' ? {} : { designation: designation.trim() }),
      ...(department === NONE ? {} : { departmentId: department }),
      ...(manager === null ? {} : { managerId: manager.id }),
      employmentType: type,
      ...(joinedOn === '' ? {} : { joinedOn }),
      isAdmin: admin,
    });
  };

  const message = refusalMessage(save.error);
  return (
    <form id={FORM_ID} className={styles.form} onSubmit={submit} noValidate>
      <TextField
        label={PEOPLE.form.workEmail}
        description={PEOPLE.form.workEmailHelp}
        value={email}
        onChange={setEmail}
        isRequired
        autoFocus
        {...errorProp(save.error, 'workEmail', own.email)}
      />
      <TextField label={PEOPLE.form.name} value={name} onChange={setName} isRequired {...errorProp(save.error, 'displayName', own.name)} />
      <Select<Option> label={PEOPLE.form.department} items={departmentOptions(departments)} value={department} onChange={(key) => key !== null && setDepartment(String(key))}>
        {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
      </Select>
      <PersonPicker label={PEOPLE.form.manager} value={manager} onChange={setManager} {...errorProp(save.error, 'managerId')} />
      <MoreOptions label={PEOPLE.form.more} forceOpen={[errorProp(save.error, 'designation'), errorProp(save.error, 'joinedOn', own.date)].some((props) => props.errorMessage !== undefined)}>
        <TextField label={PEOPLE.form.designation} value={designation} onChange={setDesignation} {...errorProp(save.error, 'designation')} />
        <div className={styles.pair}>
          <Select<Option> label={PEOPLE.form.employmentType} items={typeOptions} value={type} onChange={(key) => key !== null && setType(TYPES.find((t) => t === key) ?? 'employee')}>
            {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
          </Select>
          <DateInput label={PEOPLE.form.joinedOn} description={PEOPLE.form.joinedOnHelp} value={joinedOn} onChange={setJoinedOn} {...errorProp(save.error, 'joinedOn', own.date)} />
        </div>
        <Checkbox label={PEOPLE.form.admin} description={PEOPLE.form.adminHelp} isSelected={admin} onChange={setAdmin} />
      </MoreOptions>
      {message === null ? null : (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      )}
    </form>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Edit

export function EditPersonDrawer({ id, departments, onClose }: PersonFormProps & { id: string | undefined }): ReactNode {
  const [pending, setPending] = useState(false);
  const viewOnly = useViewOnly();
  const { api } = useWorkspace();
  const read = useQuery({ ...personAdminQuery(api, id ?? ''), enabled: id !== undefined });
  const person = read.data?.person ?? null;
  const loading = id !== undefined && person === null && !read.isError;
  const onPending = useCallback((next: boolean) => setPending(next), []);
  return (
    <Drawer
      title={person === null ? PEOPLE.details.title : PEOPLE.form.editTitle(person.displayName)}
      size="lg"
      isOpen={id !== undefined}
      onOpenChange={(open) => !open && onClose()}
      isDismissable={!pending}
      isKeyboardDismissDisabled={pending}
      footer={
        <>
          <Button slot="close">{PEOPLE.cancel}</Button>
          {/* nothing to save until the person is read: the button waits with the form, in the same place */}
          <Button
            variant="primary"
            type="submit"
            form={FORM_ID}
            isPending={pending || loading}
            pendingLabel={loading ? PEOPLE.form.loading : PEOPLE.form.saving}
            {...viewOnlyProps(viewOnly)}
          >
            {PEOPLE.form.save}
          </Button>
        </>
      }
    >
      {id === undefined ? null : read.isError ? (
        <InlineMessage
          variant="error"
          actions={
            <Button size="sm" onPress={() => void read.refetch()}>
              {PEOPLE.tryAgain}
            </Button>
          }
        >
          {PEOPLE.details.failed}
        </InlineMessage>
      ) : person === null ? (
        <FormSkeleton />
      ) : (
        <EditForm key={person.id} person={person} departments={departments} onClose={onClose} onPending={onPending} />
      )}
    </Drawer>
  );
}

/** The edit form's boxes while the person is read: a bar where each field's words will be. */
function FormSkeleton(): ReactNode {
  return (
    <div className={styles.form} aria-busy="true">
      {['40%', '55%', '45%', '60%', '35%'].map((width) => (
        <SkeletonBar key={width} width={width as `${number}%`} />
      ))}
    </div>
  );
}

function EditForm({ person, departments, onClose, onPending }: PersonFormProps & { person: WsPeopleAdminRow; onPending: (pending: boolean) => void }): ReactNode {
  const [name, setName] = useState(person.displayName);
  const [designation, setDesignation] = useState(person.designation ?? '');
  const [department, setDepartment] = useState(person.department?.id ?? NONE);
  const [manager, setManager] = useState<PickedPerson | null>(person.manager === null ? null : { id: person.manager.id, displayName: person.manager.displayName });
  const [type, setType] = useState<EmploymentChoice>(TYPES.find((t) => t === person.employmentType) ?? 'employee');
  const [joinedOn, setJoinedOn] = useState(person.joinedOn ?? '');
  const [shown, setShown] = useState(false);

  const save = useWrite(
    (api, body: WsPeopleUpdate, idempotencyKey) =>
      api.request(WS_PEOPLE_ENDPOINTS['API-306'], { params: { id: person.id }, body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: PEOPLE_READS,
      onDone: () => {
        toast.success(PEOPLE.form.saved(name.trim()));
        onClose();
      },
    },
  );
  useEffect(() => {
    onPending(save.isPending);
    return () => onPending(false);
  }, [save.isPending, onPending]);

  const own = {
    name: shown && name.trim() === '' ? PEOPLE.form.errors.name : undefined,
    date: joinedOn !== '' && !isBusinessDate(joinedOn) ? PEOPLE.form.errors.date : undefined,
  };
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setShown(true);
    if (name.trim() === '' || own.date !== undefined) return;
    const clean = designation.trim();
    const departmentId = department === NONE ? null : department;
    const managerId = manager?.id ?? null;
    const changed = {
      ...(name.trim() === person.displayName ? {} : { displayName: name.trim() }),
      ...(clean === (person.designation ?? '') ? {} : { designation: clean === '' ? null : clean }),
      ...(departmentId === (person.department?.id ?? null) ? {} : { departmentId }),
      ...(managerId === (person.manager?.id ?? null) ? {} : { managerId }),
      ...(type === person.employmentType ? {} : { employmentType: type }),
      ...(joinedOn === '' || joinedOn === person.joinedOn ? {} : { joinedOn }),
    };
    if (Object.keys(changed).length === 0) {
      toast.info(PEOPLE.form.nothing);
      onClose();
      return;
    }
    save.mutate(changed);
  };

  const message = refusalMessage(save.error);
  return (
    <form id={FORM_ID} className={styles.form} onSubmit={submit} noValidate>
      <p className={styles.muted}>
        {PEOPLE.form.workEmail}: {person.workEmail}
      </p>
      <TextField label={PEOPLE.form.name} value={name} onChange={setName} isRequired autoFocus {...errorProp(save.error, 'displayName', own.name)} />
      <div className={styles.pair}>
        <TextField label={PEOPLE.form.designation} value={designation} onChange={setDesignation} {...errorProp(save.error, 'designation')} />
        <Select<Option> label={PEOPLE.form.department} items={departmentOptions(departments)} value={department} onChange={(key) => key !== null && setDepartment(String(key))}>
          {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
        </Select>
      </div>
      <PersonPicker
        label={PEOPLE.form.manager}
        value={manager}
        onChange={setManager}
        excludeIds={[person.id]}
        {...errorProp(save.error, 'managerId')}
      />
      <div className={styles.pair}>
        <Select<Option> label={PEOPLE.form.employmentType} items={typeOptions} value={type} onChange={(key) => key !== null && setType(TYPES.find((t) => t === key) ?? 'employee')}>
          {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
        </Select>
        <DateInput
          label={PEOPLE.form.joinedOn}
          value={joinedOn}
          onChange={setJoinedOn}
          {...errorProp(save.error, 'joinedOn', own.date)}
        />
      </div>
      {message === null ? null : (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      )}
    </form>
  );
}
