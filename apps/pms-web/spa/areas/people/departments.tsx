// The departments, for an admin: a table of them with their parent, head and people, and a dialog (`?dept=new` or
// `?dept=<id>`) to add or edit one. A dialog, not a drawer: a department is three fields.
import { WS_PEOPLE_ENDPOINTS, type WsPeopleDepartment } from '@pms/contracts/api';
import { Button, cx, DataTable, type DataTableColumn, Dialog, EmptyState, InlineMessage, Link, Select, SelectItem, TextField, Toolbar, toast } from '@pms/ui';
import { type FormEvent, type ReactNode, useState } from 'react';
import { PersonPicker, type PickedPerson } from '../../shared/PersonPicker.tsx';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { invalidFields, useWrite } from '../../shared/write.ts';
import { PEOPLE, refusalText } from './copy.ts';
import { refusalMessage, refusalOf } from './errors.ts';
import { PersonCell } from './parts.tsx';
import { PEOPLE_READS } from './queries.ts';
import styles from './people.module.css';

const TOP = 'top';
type Option = { readonly id: string; readonly name: string };
const DIALOG_FORM = 'department-form';

export interface DepartmentsViewProps {
  departments: readonly WsPeopleDepartment[];
  /** The address of the directory filtered to a department. */
  peopleHref: (departmentId: string) => string;
  onAdd: () => void;
  onEdit: (id: string) => void;
}

export function DepartmentsView({ departments, peopleHref, onAdd, onEdit }: DepartmentsViewProps): ReactNode {
  const viewOnly = useViewOnly();
  const columns: DataTableColumn<WsPeopleDepartment>[] = [
    { id: 'name', header: PEOPLE.departments.columns.name, cell: (d) => <span className={styles.name}>{d.name}</span>, width: '22%' },
    { id: 'parent', header: PEOPLE.departments.columns.parent, cell: (d) => <span className={styles.text}>{d.parent?.name ?? PEOPLE.departments.topLevel}</span>, width: '18%' },
    { id: 'head', header: PEOPLE.departments.columns.head, cell: (d) => (d.head === null ? <span className={styles.muted}>{PEOPLE.departments.noHead}</span> : <PersonCell name={d.head.displayName} />), width: '28%' },
    {
      id: 'people',
      header: PEOPLE.departments.columns.people,
      align: 'end',
      cell: (d) => (
        <Link href={peopleHref(d.id)} variant="inline">
          {PEOPLE.count(d.peopleCount)}
        </Link>
      ),
    },
    {
      id: 'actions',
      header: PEOPLE.departments.columns.actions,
      hideHeader: true,
      align: 'end',
      cell: (d) => (
        <Button variant="quiet" size="sm" aria-label={PEOPLE.departments.editLabel(d.name)} {...viewOnlyProps(viewOnly)} onPress={() => onEdit(d.id)}>
          {PEOPLE.departments.editShort}
        </Button>
      ),
    },
  ];
  return (
    <div className={styles.stack}>
      <Toolbar
        aria-label={PEOPLE.departments.caption}
        end={
          <Button {...viewOnlyProps(viewOnly)} onPress={onAdd}>
            {PEOPLE.departments.add}
          </Button>
        }
      />
      <div data-tour="people.list" className={cx(styles.listBox, 'motion-rise')}>
        <DataTable
          caption={PEOPLE.departments.caption}
          columns={columns}
          rows={departments}
          rowKey={(d) => d.id}
          empty={
            <EmptyState
              title={PEOPLE.departments.empty.title}
              headingLevel={3}
              reserveRows={5}
              action={
                <Button variant="primary" {...viewOnlyProps(viewOnly)} onPress={onAdd}>
                  {PEOPLE.departments.add}
                </Button>
              }
            >
              {PEOPLE.departments.empty.body}
            </EmptyState>
          }
        />
      </div>
    </div>
  );
}

export interface DepartmentDialogProps {
  /** `new`, a department's id, or undefined while closed. */
  value: string | undefined;
  departments: readonly WsPeopleDepartment[];
  onClose: () => void;
}

export function DepartmentDialog({ value, departments, onClose }: DepartmentDialogProps): ReactNode {
  const existing = value === undefined || value === 'new' ? null : (departments.find((d) => d.id === value) ?? null);
  const open = value !== undefined && (value === 'new' || existing !== null);
  return <DepartmentForm key={value ?? 'closed'} open={open} existing={existing} departments={departments} onClose={onClose} />;
}

function DepartmentForm({ open, existing, departments, onClose }: { open: boolean; existing: WsPeopleDepartment | null; departments: readonly WsPeopleDepartment[]; onClose: () => void }): ReactNode {
  const viewOnly = useViewOnly();
  const [name, setName] = useState(existing?.name ?? '');
  const [parent, setParent] = useState(existing?.parent?.id ?? TOP);
  const [head, setHead] = useState<PickedPerson | null>(existing?.head === null || existing === null ? null : { id: existing.head.id, displayName: existing.head.displayName });
  const [shown, setShown] = useState(false);
  const words = PEOPLE.departments.dialog;

  const save = useWrite(
    (api, body: { name: string; parentId: string | null; headPersonId: string | null }, idempotencyKey) =>
      (existing === null
        ? api.request(WS_PEOPLE_ENDPOINTS['API-311'], { body, idempotencyKey })
        : api.request(WS_PEOPLE_ENDPOINTS['API-312'], { params: { id: existing.id }, body, idempotencyKey })
      ).then((answer) => answer.data),
    {
      invalidates: PEOPLE_READS,
      onDone: () => {
        toast.success(existing === null ? words.added(name.trim()) : words.saved(name.trim()));
        onClose();
      },
    },
  );

  // a department can sit under any other department, never itself: whether it would loop is the server's to say
  const parents: Option[] = [{ id: TOP, name: PEOPLE.departments.topLevel }, ...departments.filter((d) => d.id !== existing?.id).map((d) => ({ id: d.id, name: d.name }))];
  const refused = invalidFields(save.error);
  const reason = refusalOf(save.error);
  const nameError = shown && name.trim() === '' ? words.errors.name : refused.includes('name') ? (reason === null ? undefined : (refusalText(reason) ?? undefined)) : undefined;
  const headError = refused.includes('headPersonId') && reason !== null ? (refusalText(reason) ?? undefined) : undefined;

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setShown(true);
    if (name.trim() === '') return;
    save.mutate({ name: name.trim(), parentId: parent === TOP ? null : parent, headPersonId: head?.id ?? null });
  };
  const message = refusalMessage(save.error);
  return (
    <Dialog
      variant="form"
      title={existing === null ? words.addTitle : words.editTitle(existing.name)}
      isOpen={open}
      onOpenChange={(next) => !next && !save.isPending && onClose()}
      isKeyboardDismissDisabled={save.isPending}
      actions={
        <>
          <Button slot="close">{PEOPLE.cancel}</Button>
          <Button variant="primary" type="submit" form={DIALOG_FORM} isPending={save.isPending} pendingLabel={existing === null ? words.adding : words.saving} {...viewOnlyProps(viewOnly)}>
            {existing === null ? words.add : words.save}
          </Button>
        </>
      }
    >
      <form id={DIALOG_FORM} className={styles.form} onSubmit={submit} noValidate>
        <TextField label={words.name} value={name} onChange={setName} isRequired autoFocus {...(nameError === undefined ? {} : { errorMessage: nameError })} />
        <Select<Option> label={words.parent} description={words.parentHelp} items={parents} value={parent} onChange={(key) => key !== null && setParent(String(key))}>
          {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
        </Select>
        <PersonPicker label={words.head} description={words.headHelp} value={head} onChange={setHead} {...(headError === undefined ? {} : { errorMessage: headError })} />
        {message === null ? null : (
          <InlineMessage variant="error" live>
            {message}
          </InlineMessage>
        )}
      </form>
    </Dialog>
  );
}
