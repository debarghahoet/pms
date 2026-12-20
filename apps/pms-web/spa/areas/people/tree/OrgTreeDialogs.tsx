import type { PilotOrgMemberNode, PilotOrgUnitNode, PilotPosition } from '@pms/contracts/api';
import { Button, Dialog, Select, SelectItem, TextField, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { PEOPLE } from '../copy.ts';
import { useAssignOrgMember, useDeletePod, useSlashOrgMember } from '../mutations.ts';
import styles from './orgTree.module.css';

const NONE = '__none__';

export function AssignMemberDialog({
  member,
  members,
  pods,
  positions,
  onClose,
}: {
  member: PilotOrgMemberNode | null;
  members: readonly PilotOrgMemberNode[];
  pods: readonly PilotOrgUnitNode[];
  positions: readonly PilotPosition[];
  onClose: () => void;
}): ReactNode {
  const words = PEOPLE.tree.assignDialog;
  const [managerId, setManagerId] = useState(member?.managerId ?? NONE);
  const [podId, setPodId] = useState(member?.podId ?? NONE);
  const [positionId, setPositionId] = useState(member?.position?.id ?? NONE);
  const [designation, setDesignation] = useState(member?.designation ?? '');
  const [reason, setReason] = useState('');
  const assign = useAssignOrgMember(() => {
    void toast.success(PEOPLE.tree.memberAssigned);
    onClose();
  });
  if (member === null) return null;

  const managerItems = [{ id: NONE, label: words.none }, ...members.filter((m) => m.personId !== member.personId).map((m) => ({ id: m.personId, label: m.displayName }))];
  const podItems = [{ id: NONE, label: words.none }, ...pods.map((p) => ({ id: p.id, label: p.name }))];
  const posItems = [{ id: NONE, label: words.none }, ...positions.map((p) => ({ id: p.id, label: p.name }))];

  return (
    <Dialog
      variant="form"
      title={words.title(member.displayName)}
      isOpen
      onOpenChange={(next) => !next && onClose()}
      actions={
        <>
          <Button slot="close">{PEOPLE.cancel}</Button>
          <Button
            variant="primary"
            isPending={assign.isPending}
            pendingLabel={words.saving}
            onPress={() =>
              assign.mutate({
                personId: member.personId,
                managerId: managerId === NONE ? null : managerId,
                podId: podId === NONE ? null : podId,
                positionId: positionId === NONE ? null : positionId,
                designation: designation.trim() || null,
                ...(reason.trim() ? { overrideReason: reason.trim() } : {}),
              })
            }
          >
            {words.submit}
          </Button>
        </>
      }
    >
      <div className={styles.stack}>
        <p className={styles.nodeSub}>{words.note}</p>
        <Select label={words.manager} items={managerItems} value={managerId} onChange={(k) => setManagerId(String(k ?? NONE))}>
          {(item) => <SelectItem id={item.id}>{item.label}</SelectItem>}
        </Select>
        <Select label={words.pod} items={podItems} value={podId} onChange={(k) => setPodId(String(k ?? NONE))}>
          {(item) => <SelectItem id={item.id}>{item.label}</SelectItem>}
        </Select>
        <Select label={words.position} items={posItems} value={positionId} onChange={(k) => setPositionId(String(k ?? NONE))}>
          {(item) => <SelectItem id={item.id}>{item.label}</SelectItem>}
        </Select>
        <TextField label={words.designation} value={designation} onChange={setDesignation} />
        <TextField label={words.reason} value={reason} onChange={setReason} />
      </div>
    </Dialog>
  );
}

export function SlashDialogs({
  member,
  parentName,
  pod,
  onCloseMember,
  onClosePod,
}: {
  member: PilotOrgMemberNode | null;
  parentName: string | null;
  pod: PilotOrgUnitNode | null;
  onCloseMember: () => void;
  onClosePod: () => void;
}): ReactNode {
  const slashMember = useSlashOrgMember((res) => {
    void toast.success(PEOPLE.tree.memberSlashed(res.reparentedCount, res.becameUnassigned));
    onCloseMember();
  });
  const deletePod = useDeletePod((res) => {
    void toast.success(PEOPLE.tree.podDeleted(res.movedUnits, res.movedMembers));
    onClosePod();
  });
  const sw = PEOPLE.tree.slashDialog;
  const pw = PEOPLE.tree.slashPodConfirm;

  return (
    <>
      {member ? (
        <Dialog variant="confirm" title={sw.title(member.displayName)} isOpen onOpenChange={(next) => !next && onCloseMember()} actions={<><Button slot="close">{PEOPLE.cancel}</Button><Button variant="danger" isPending={slashMember.isPending} pendingLabel={sw.working} onPress={() => slashMember.mutate({ personId: member.personId })}>{sw.confirm}</Button></>}>
          <p className={styles.nodeSub}>{member.directReportCount === 0 ? sw.bodyNoReports : member.isDepartmentHead || parentName === null ? sw.bodyDeptHead(member.directReportCount) : sw.bodyShiftUp(member.directReportCount, parentName)}</p>
        </Dialog>
      ) : null}
      {pod ? (
        <Dialog variant="confirm" title={pw.title(pod.name)} isOpen onOpenChange={(next) => !next && onClosePod()} actions={<><Button slot="close">{PEOPLE.cancel}</Button><Button variant="danger" isPending={deletePod.isPending} pendingLabel={pw.working} onPress={() => deletePod.mutate({ id: pod.id })}>{pw.confirm}</Button></>}>
          <p className={styles.nodeSub}>{pw.body}</p>
        </Dialog>
      ) : null}
    </>
  );
}
