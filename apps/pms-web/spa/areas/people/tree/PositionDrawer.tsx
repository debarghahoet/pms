// Add a position, or edit one (and archive it from the Positions card): a drawer over the tree (`?position=new`, `?position=<id>`). A
// department's positions are its own words for its roles. An edit sends only what changed, with the version it read.
import { PILOT_POSITION_DESC_MAX, PILOT_POSITION_NAME_MAX, type PilotOrgTreeResponse, type PilotPosition } from '@pms/contracts/api';
import { Button, Drawer, InlineMessage, NumberField, TextField, toast } from '@pms/ui';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { useViewOnly, viewOnlyProps } from '../../../shared/viewAs/index.ts';
import { invalidFields, writeMessage } from '../../../shared/write.ts';
import { FormStack } from '../components/frames.tsx';
import { PEOPLE } from '../copy.ts';
import { usePendingFlag, useReportPending } from '../forms/usePending.ts';
import { type PositionUpdateVars, useCreatePosition, useUpdatePosition } from '../mutations.ts';

const FORM_ID = 'org-position-form';
const W = PEOPLE.tree.positionDrawer;

export interface PositionDrawerProps {
  isOpen: boolean;
  /** `new`, or the id of the position being edited. */
  value: string | undefined;
  tree: PilotOrgTreeResponse;
  /** The department's positions, archived ones too; undefined while they load (the drawer waits). */
  positions: readonly PilotPosition[] | undefined;
  onClose: () => void;
}

export function PositionDrawer({ isOpen, value, tree, positions, onClose }: PositionDrawerProps): ReactNode {
  const [pending, report] = usePendingFlag();
  const viewOnly = useViewOnly();
  const position = value === undefined || value === 'new' ? null : ((positions ?? []).find((candidate) => candidate.id === value) ?? null);
  const editing = position !== null;
  // an id that is no position here (it was removed, or is another department's) is a closed drawer, never the Add form
  const unknown = value !== undefined && value !== 'new' && positions !== undefined && position === null;
  useEffect(() => {
    if (isOpen && unknown) onClose();
  }, [isOpen, unknown, onClose]);
  return (
    <Drawer
      title={editing ? W.editTitle : W.addTitle}
      description={W.help}
      isOpen={isOpen && !unknown && (value === 'new' || positions !== undefined)}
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
      {isOpen && !unknown ? <PositionForm key={value} position={position} departmentId={tree.department.id} onClose={onClose} onPending={report} /> : null}
    </Drawer>
  );
}

function PositionForm({ position, departmentId, onClose, onPending }: { position: PilotPosition | null; departmentId: string; onClose: () => void; onPending: (pending: boolean) => void }): ReactNode {
  const [name, setName] = useState(position?.name ?? '');
  const [level, setLevel] = useState<number | undefined>(position?.tier ?? 2);
  const [description, setDescription] = useState(position?.description ?? '');
  const [shown, setShown] = useState(false);
  const [nothing, setNothing] = useState(false);

  const create = useCreatePosition((_data, vars) => {
    toast.success(PEOPLE.tree.toasts.positionAdded(vars.name));
    onClose();
  });
  const update = useUpdatePosition((_data, vars) => {
    toast.success(PEOPLE.tree.toasts.positionSaved(vars.name ?? position?.name ?? ''));
    onClose();
  });
  const write = position === null ? create : update;
  useReportPending(write.isPending, onPending);

  const trimmed = name.trim();
  const own = {
    name: invalidFields(write.error).includes('name') ? W.errors.nameTaken : shown && trimmed === '' ? W.errors.name : shown && trimmed.length > PILOT_POSITION_NAME_MAX ? W.errors.long(PILOT_POSITION_NAME_MAX) : undefined,
    level: shown && (level === undefined || !Number.isInteger(level) || level < 1 || level > 20) ? W.errors.level : undefined,
    description: shown && description.trim().length > PILOT_POSITION_DESC_MAX ? W.errors.long(PILOT_POSITION_DESC_MAX) : undefined,
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setShown(true);
    const text = description.trim();
    if (trimmed === '' || trimmed.length > PILOT_POSITION_NAME_MAX || level === undefined || !Number.isInteger(level) || level < 1 || level > 20 || text.length > PILOT_POSITION_DESC_MAX) return;
    if (position === null) {
      create.mutate({ departmentId, name: trimmed, tier: level, description: text === '' ? null : text });
      return;
    }
    const changes: Omit<PositionUpdateVars, 'id' | 'version'> = {
      ...(trimmed === position.name ? {} : { name: trimmed }),
      ...(level === position.tier ? {} : { tier: level }),
      ...(text === (position.description ?? '') ? {} : { description: text === '' ? null : text }),
    };
    if (Object.keys(changes).length === 0) return setNothing(true);
    setNothing(false);
    update.mutate({ id: position.id, version: position.version, ...changes });
  };

  const message = invalidFields(write.error).length === 0 ? writeMessage(write.error) : null;
  return (
    <FormStack id={FORM_ID} onSubmit={submit}>
      <TextField label={W.name} value={name} onChange={(next) => { setName(next); write.reset(); }} isRequired autoFocus {...(own.name === undefined ? {} : { errorMessage: own.name })} />
      <NumberField label={W.level} description={W.levelHelp} value={level ?? null} onChange={(next) => setLevel(next ?? undefined)} min={1} max={20} {...(own.level === undefined ? {} : { errorMessage: own.level })} />
      <TextField label={W.description} value={description} onChange={setDescription} {...(own.description === undefined ? {} : { errorMessage: own.description })} />
      {nothing ? <InlineMessage variant="info" live>{W.errors.nothing}</InlineMessage> : null}
      {message === null ? null : (
        <InlineMessage variant="error" live>
          {message}
        </InlineMessage>
      )}
    </FormStack>
  );
}
