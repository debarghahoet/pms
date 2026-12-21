// Add a pod, or edit one: a drawer over the tree (`?pod=new`, `?pod=<id>`). The pod's name, its head (a person, searched) and the pod it
// sits under. An edit sends only what changed. The footer holds the one primary button, which submits the form by its id.
import { PILOT_POD_NAME_MAX, type PilotOrgTreeResponse, type PilotOrgUnitNode } from '@pms/contracts/api';
import { Button, ComboBox, type ComboBoxItem, Drawer, InlineMessage, TextField, toast } from '@pms/ui';
import { type FormEvent, type ReactNode, useEffect, useMemo, useState } from 'react';
import { PersonPicker, type PickedPerson } from '../../../shared/PersonPicker.tsx';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { invalidFields, writeMessage } from '../../../shared/write.ts';
import { FormStack } from '../components/frames.tsx';
import { PEOPLE } from '../copy.ts';
import { useCreatePod, useUpdatePod, type PodUpdateVars } from '../mutations.ts';
import { usePendingFlag, useReportPending } from '../forms/usePending.ts';
import { podParents } from './treeModel.ts';

const FORM_ID = 'org-pod-form';
const W = PEOPLE.tree.podDrawer;

export interface PodDrawerProps {
  isOpen: boolean;
  /** `new`, or the id of the pod being edited. */
  value: string | undefined;
  tree: PilotOrgTreeResponse;
  onClose: () => void;
}

export function PodDrawer({ isOpen, value, tree, onClose }: PodDrawerProps): ReactNode {
  const [pending, report] = usePendingFlag();
  const viewOnly = useViewOnly();
  const pod = value === undefined || value === 'new' ? null : (tree.pods.find((candidate) => candidate.id === value) ?? null);
  const editing = pod !== null;
  // an id that is no pod here (it was removed) is a closed drawer, never the Add form
  const unknown = value !== undefined && value !== 'new' && pod === null;
  useEffect(() => {
    if (isOpen && unknown) onClose();
  }, [isOpen, unknown, onClose]);
  return (
    <Drawer
      title={editing ? W.editTitle : W.addTitle}
      description={W.help}
      isOpen={isOpen && !unknown}
      onOpenChange={(open) => !open && onClose()}
      isDismissable={!pending}
      isKeyboardDismissDisabled={pending}
      footer={
        <>
          <Button slot="close">{PEOPLE.cancel}</Button>
          <Button variant="primary" type="submit" form={FORM_ID} isPending={pending} pendingLabel={editing ? W.saving : W.adding} {...viewOnlyProps(viewOnly)}>
            {editing ? W.save : W.add}
          </Button>
        </>
      }
    >
      {isOpen && !unknown ? <PodForm key={value} pod={pod} tree={tree} onClose={onClose} onPending={report} /> : null}
    </Drawer>
  );
}

function PodForm({ pod, tree, onClose, onPending }: { pod: PilotOrgUnitNode | null; tree: PilotOrgTreeResponse; onClose: () => void; onPending: (pending: boolean) => void }): ReactNode {
  const [name, setName] = useState(pod?.name ?? '');
  const [head, setHead] = useState<PickedPerson | null>(pod?.head ?? null);
  const [parentId, setParentId] = useState(pod?.parentId ?? tree.department.id);
  const [error, setError] = useState<string | undefined>();
  const [nothing, setNothing] = useState(false);

  const create = useCreatePod((_data, vars) => {
    toast.success(PEOPLE.tree.toasts.podAdded(vars.name));
    onClose();
  });
  const update = useUpdatePod((_data, vars) => {
    toast.success(PEOPLE.tree.toasts.podSaved(vars.name ?? pod?.name ?? ''));
    onClose();
  });
  const write = pod === null ? create : update;
  useReportPending(write.isPending, onPending);

  const parents = useMemo<ComboBoxItem[]>(
    () => [{ id: tree.department.id, label: W.topLevel(tree.department.name) }, ...podParents(tree, pod?.id ?? null).map((candidate) => ({ id: candidate.id, label: candidate.name }))],
    [tree, pod?.id],
  );

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === '') return setError(W.errors.name);
    if (trimmed.length > PILOT_POD_NAME_MAX) return setError(W.errors.nameLong(PILOT_POD_NAME_MAX));
    setError(undefined);
    if (pod === null) {
      create.mutate({ departmentId: tree.department.id, name: trimmed, ...(parentId === tree.department.id ? {} : { parentUnitId: parentId }), ...(head === null ? {} : { headPersonId: head.id }) });
      return;
    }
    // only what changed: the server marks nothing else
    const changes: Omit<PodUpdateVars, 'id'> = {
      ...(trimmed === pod.name ? {} : { name: trimmed }),
      ...(parentId === (pod.parentId ?? tree.department.id) ? {} : { parentUnitId: parentId }),
      ...((head?.id ?? null) === (pod.head?.id ?? null) ? {} : { headPersonId: head?.id ?? null }),
    };
    if (Object.keys(changes).length === 0) return setNothing(true);
    setNothing(false);
    update.mutate({ id: pod.id, ...changes });
  };

  const refused = invalidFields(write.error);
  const message = refused.length === 0 ? writeMessage(write.error) : null;
  return (
    <FormStack id={FORM_ID} onSubmit={submit}>
      <TextField label={W.name} value={name} onChange={setName} isRequired autoFocus {...(error === undefined ? {} : { errorMessage: error })} />
      <PersonPicker label={W.head} description={W.headHelp} value={head} onChange={setHead} {...(refused.includes('headPersonId') ? { errorMessage: W.errors.head } : {})} />
      <ComboBox label={W.parent} items={parents} selectedKey={parentId} onSelectionChange={(key) => setParentId(key ?? tree.department.id)} emptyText={W.noMatch} {...(refused.includes('parentUnitId') ? { errorMessage: W.errors.parent } : {})} />
      {nothing ? <InlineMessage variant="info" live>{W.errors.nothing}</InlineMessage> : null}
      {message === null ? null : (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      )}
    </FormStack>
  );
}
