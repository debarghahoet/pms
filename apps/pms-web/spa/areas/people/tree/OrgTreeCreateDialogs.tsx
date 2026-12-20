import { Button, Dialog, NumberField, TextField, toast } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { PEOPLE } from '../copy.ts';
import { useCreatePod, useCreatePosition } from '../mutations.ts';
import styles from './orgTree.module.css';

export function AddPodDialog({ open, departmentId, onClose }: { open: boolean; departmentId: string; onClose: () => void }): ReactNode {
  const words = PEOPLE.tree.podDialog;
  const [name, setName] = useState('');
  const create = useCreatePod((_d, v) => {
    void toast.success(PEOPLE.tree.podCreated(v.name));
    setName('');
    onClose();
  });
  return (
    <Dialog
      variant="form"
      title={words.title}
      isOpen={open}
      onOpenChange={(next) => !next && onClose()}
      actions={
        <>
          <Button slot="close">{PEOPLE.cancel}</Button>
          <Button variant="primary" isPending={create.isPending} pendingLabel={words.saving} onPress={() => name.trim() && create.mutate({ departmentId, name: name.trim() })}>
            {words.submit}
          </Button>
        </>
      }
    >
      <TextField label={words.name} value={name} onChange={setName} isRequired autoFocus />
    </Dialog>
  );
}

export function AddPositionDialog({ open, departmentId, onClose }: { open: boolean; departmentId: string; onClose: () => void }): ReactNode {
  const words = PEOPLE.tree.positionDialog;
  const [name, setName] = useState('');
  const [tier, setTier] = useState(2);
  const [description, setDescription] = useState('');
  const create = useCreatePosition((_d, v) => {
    void toast.success(PEOPLE.tree.positionCreated(v.name));
    setName('');
    setDescription('');
    onClose();
  });
  return (
    <Dialog
      variant="form"
      title={words.title}
      isOpen={open}
      onOpenChange={(next) => !next && onClose()}
      actions={
        <>
          <Button slot="close">{PEOPLE.cancel}</Button>
          <Button
            variant="primary"
            isPending={create.isPending}
            pendingLabel={words.saving}
            onPress={() => name.trim() && create.mutate({ departmentId, name: name.trim(), tier, description: description.trim() || null })}
          >
            {words.submit}
          </Button>
        </>
      }
    >
      <div className={styles.stack}>
        <TextField label={words.name} value={name} onChange={setName} isRequired autoFocus />
        <NumberField label={words.tier} value={tier} onChange={(v) => setTier(v ?? 2)} min={1} max={20} />
        <TextField label={words.description} value={description} onChange={setDescription} />
      </div>
    </Dialog>
  );
}
