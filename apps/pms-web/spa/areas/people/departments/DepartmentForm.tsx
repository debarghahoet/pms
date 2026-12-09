import type { WsPeopleDepartment } from '@pms/contracts/api';
import { Button, Dialog, InlineMessage, Select, SelectItem, TextField, toast } from '@pms/ui';
import { type FormEvent, type ReactNode, useState } from 'react';
import { PersonPicker, type PickedPerson } from '../../../shared/PersonPicker.tsx';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { invalidFields } from '../../../shared/write.ts';
import { FormStack } from '../components/frames.tsx';
import { PEOPLE, refusalText } from '../copy.ts';
import { refusalMessage, refusalOf } from '../errors.ts';
import type { Choice } from '../model.ts';
import { useSaveDepartment } from '../mutations.ts';

const TOP = 'top';
const FORM_ID = 'department-form';

export interface DepartmentFormProps {
  open: boolean;
  /** The department being edited; null for a new one. */
  existing: WsPeopleDepartment | null;
  departments: readonly WsPeopleDepartment[];
  onClose: () => void;
}

/** The department's name, where it sits and who heads it, in a dialog whose one primary button submits it. */
export function DepartmentForm({ open, existing, departments, onClose }: DepartmentFormProps): ReactNode {
  const viewOnly = useViewOnly();
  const [name, setName] = useState(existing?.name ?? '');
  const [parent, setParent] = useState(existing?.parent?.id ?? TOP);
  const [head, setHead] = useState<PickedPerson | null>(existing === null || existing.head === null ? null : { id: existing.head.id, displayName: existing.head.displayName });
  const [shown, setShown] = useState(false);
  const words = PEOPLE.departments.dialog;

  const save = useSaveDepartment(existing?.id ?? null, () => {
    toast.success(existing === null ? words.added(name.trim()) : words.saved(name.trim()));
    onClose();
  });

  // a department can sit under any other department, never itself: whether it would loop is the server's to say
  const parents: Choice[] = [{ id: TOP, name: PEOPLE.departments.topLevel }, ...departments.filter((d) => d.id !== existing?.id).map((d) => ({ id: d.id, name: d.name }))];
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
          <Button variant="primary" type="submit" form={FORM_ID} isPending={save.isPending} pendingLabel={existing === null ? words.adding : words.saving} {...viewOnlyProps(viewOnly)}>
            {existing === null ? words.add : words.save}
          </Button>
        </>
      }
    >
      <FormStack id={FORM_ID} onSubmit={submit}>
        <TextField label={words.name} value={name} onChange={setName} isRequired autoFocus {...(nameError === undefined ? {} : { errorMessage: nameError })} />
        <Select<Choice> label={words.parent} description={words.parentHelp} items={parents} value={parent} onChange={(key) => key !== null && setParent(String(key))}>
          {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
        </Select>
        <PersonPicker label={words.head} description={words.headHelp} value={head} onChange={setHead} {...(headError === undefined ? {} : { errorMessage: headError })} />
        {message === null ? null : (
          <InlineMessage variant="error" live>
            {message}
          </InlineMessage>
        )}
      </FormStack>
    </Dialog>
  );
}
