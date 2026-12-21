// Change one person's reporting line: manager, pod, position and designation, in a drawer over the tree (`?assign=<person id>`). Only the
// fields that changed are sent, because the server marks each field it receives as set by hand, and Keka then leaves it alone.
import { formatEventDate } from '../../../format.ts';
import { PILOT_OVERRIDE_REASON_MAX, type PilotOrgMemberNode, type PilotOrgTreeResponse } from '@pms/contracts/api';
import { Button, ComboBox, type ComboBoxItem, Drawer, InlineMessage, TextField, toast } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useMemo, useState } from 'react';
import { PersonPicker, type PickedPerson } from '../../../shared/PersonPicker.tsx';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { invalidFields, writeMessage } from '../../../shared/write.ts';
import { FormStack } from '../components/frames.tsx';
import { PEOPLE } from '../copy.ts';
import { usePendingFlag, useReportPending } from '../forms/usePending.ts';
import { type AssignOrgMemberVars, useAssignOrgMember } from '../mutations.ts';
import { personQuery } from '../queries.ts';
import { heldByHand } from './treeModel.ts';

const FORM_ID = 'org-assign-form';
const W = PEOPLE.tree.assignDrawer;
const DESIGNATION_MAX = 120;
const NONE = 'none';

export interface AssignDrawerProps {
  isOpen: boolean;
  /** The person's id. */
  value: string | undefined;
  tree: PilotOrgTreeResponse;
  onClose: () => void;
}

export function AssignDrawer({ isOpen, value, tree, onClose }: AssignDrawerProps): ReactNode {
  const [pending, report] = usePendingFlag();
  const viewOnly = useViewOnly();
  const member = value === undefined ? undefined : tree.members.find((candidate) => candidate.personId === value);
  return (
    <Drawer
      title={W.title(member?.displayName ?? '')}
      description={W.help}
      isOpen={isOpen && member !== undefined}
      onOpenChange={(open) => !open && onClose()}
      isDismissable={!pending}
      isKeyboardDismissDisabled={pending}
      footer={
        <>
          <Button slot="close">{PEOPLE.cancel}</Button>
          <Button variant="primary" type="submit" form={FORM_ID} isPending={pending} pendingLabel={W.saving} {...viewOnlyProps(viewOnly)}>
            {W.save}
          </Button>
        </>
      }
    >
      {isOpen && member !== undefined ? <AssignForm key={member.personId} member={member} tree={tree} onClose={onClose} onPending={report} /> : null}
    </Drawer>
  );
}

function AssignForm({ member, tree, onClose, onPending }: { member: PilotOrgMemberNode; tree: PilotOrgTreeResponse; onClose: () => void; onPending: (pending: boolean) => void }): ReactNode {
  const { api } = useWorkspace();
  // the manager's name: from the tree when they are in this department, from the department's or a pod's head, else read (a manager is often
  // in another department). The picker shows them; whether they are known never decides what is sent.
  const known = useMemo<PickedPerson | null>(() => {
    if (member.managerId === null) return null;
    const found = tree.members.find((candidate) => candidate.personId === member.managerId);
    if (found !== undefined) return { id: found.personId, displayName: found.displayName };
    const heads = [tree.department.head, ...tree.pods.map((pod) => pod.head)];
    const head = heads.find((candidate) => candidate?.id === member.managerId);
    return head === undefined || head === null ? null : { id: head.id, displayName: head.displayName };
  }, [member.managerId, tree.members, tree.pods, tree.department.head]);
  const lookup = useQuery({ ...personQuery(api, member.managerId ?? ''), enabled: member.managerId !== null && known === null });
  const current: PickedPerson | null = known ?? (member.managerId !== null && lookup.data !== undefined ? { id: member.managerId, displayName: lookup.data.person.displayName } : null);
  // undefined until the admin chooses (or empties) the field: only then is a manager sent
  const [chosen, setChosen] = useState<PickedPerson | null | undefined>(undefined);
  const manager = chosen === undefined ? current : chosen;
  const [podId, setPodId] = useState(member.podId ?? NONE);
  const [positionId, setPositionId] = useState(member.position?.id ?? NONE);
  const [designation, setDesignation] = useState(member.designation ?? '');
  const [reason, setReason] = useState('');
  const [shown, setShown] = useState(false);
  const [nothing, setNothing] = useState(false);

  const assign = useAssignOrgMember(() => {
    toast.success(PEOPLE.tree.toasts.assigned);
    onClose();
  });
  useReportPending(assign.isPending, onPending);

  const pods = useMemo<ComboBoxItem[]>(() => [{ id: NONE, label: W.none }, ...tree.pods.map((pod) => ({ id: pod.id, label: pod.name }))], [tree.pods]);
  const positions = useMemo<ComboBoxItem[]>(() => [{ id: NONE, label: W.none }, ...tree.positions.filter((position) => !position.archived || position.id === member.position?.id).map((position) => ({ id: position.id, label: position.name }))], [tree.positions, member.position?.id]);

  const own = {
    designation: shown && designation.trim().length > DESIGNATION_MAX ? W.errors.long(DESIGNATION_MAX) : undefined,
    reason: shown && reason.trim().length > PILOT_OVERRIDE_REASON_MAX ? W.errors.long(PILOT_OVERRIDE_REASON_MAX) : undefined,
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setShown(true);
    const text = designation.trim();
    if (text.length > DESIGNATION_MAX || reason.trim().length > PILOT_OVERRIDE_REASON_MAX) return;
    const changes: Omit<AssignOrgMemberVars, 'personId' | 'overrideReason'> = {
      ...(chosen === undefined || (chosen?.id ?? null) === member.managerId ? {} : { managerId: chosen?.id ?? null }),
      ...((podId === NONE ? null : podId) === member.podId ? {} : { podId: podId === NONE ? null : podId }),
      ...((positionId === NONE ? null : positionId) === (member.position?.id ?? null) ? {} : { positionId: positionId === NONE ? null : positionId }),
      ...((text === '' ? null : text) === member.designation ? {} : { designation: text === '' ? null : text }),
    };
    if (Object.keys(changes).length === 0) return setNothing(true);
    setNothing(false);
    assign.mutate({ personId: member.personId, ...changes, ...(reason.trim() === '' ? {} : { overrideReason: reason.trim() }) });
  };

  // what the server refused is shown on its field (it sends the field, not the reason, so each wording is true for every reason)
  const refused = invalidFields(assign.error);
  const message = refused.length === 0 ? writeMessage(assign.error) : null;
  const refusal = (field: string, words: string): { errorMessage?: string } => (refused.includes(field) ? { errorMessage: words } : {});
  return (
    <FormStack id={FORM_ID} onSubmit={submit}>
      {heldByHand(member).map((held) => (
        <InlineMessage key={held.field} variant="info">
          {W.heldNote(PEOPLE.tree.fields[held.field], held.setByName, formatEventDate(held.setAt), held.reason)}
        </InlineMessage>
      ))}
      <PersonPicker label={W.manager} value={manager} onChange={setChosen} excludeIds={[member.personId]} autoFocus {...refusal('managerId', W.errors.manager)} />
      <ComboBox label={W.pod} items={pods} selectedKey={podId} onSelectionChange={(key) => setPodId(key ?? NONE)} emptyText={W.noMatch} {...refusal('podId', W.errors.pod)} />
      <ComboBox label={W.position} items={positions} selectedKey={positionId} onSelectionChange={(key) => setPositionId(key ?? NONE)} emptyText={W.noMatch} {...refusal('positionId', W.errors.position)} />
      <TextField label={W.designation} value={designation} onChange={setDesignation} {...(own.designation === undefined ? {} : { errorMessage: own.designation })} />
      <TextField label={W.reason} description={W.reasonHelp} value={reason} onChange={setReason} {...(own.reason === undefined ? {} : { errorMessage: own.reason })} />
      {nothing ? <InlineMessage variant="info" live>{W.errors.nothing}</InlineMessage> : null}
      {message === null ? null : (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      )}
    </FormStack>
  );
}
