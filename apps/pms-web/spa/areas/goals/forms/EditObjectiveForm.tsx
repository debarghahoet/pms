// Edit a goal in the drawer: its title, description, status, the goal it aligns to, and its weight. Sends only what changed,
// and sends nothing (it just leaves) when nothing did.
import { WS_OKR_LIMITS, type WsOkrObjectiveDetail, type WsOkrStatus, type WsOkrUpdateBody } from '@pms/contracts/api';
import { NumberField, TextArea, TextField, toast } from '@pms/ui';
import { type FormEvent, type ReactNode, useState } from 'react';
import { invalidFields, useWrite } from '../../../shared/write.ts';
import { Choice } from '../components/Choice.tsx';
import { ParentPicker } from '../components/ParentPicker.tsx';
import { Refusal } from '../components/Refusal.tsx';
import { GOALS } from '../copy.ts';
import { asStatus, STATUS_OPTIONS } from '../options.ts';
import { GOAL_READS, updateGoal } from '../queries.ts';
import { useParentOptions } from './useParentOptions.ts';
import { FORM_ID, type FormProps, usePending } from './shared.ts';
import { overLimit } from './validation.ts';
import styles from './forms.module.css';

export function EditObjectiveForm({ detail, onDone, onPending }: FormProps & { detail: WsOkrObjectiveDetail }): ReactNode {
  const o = detail.objective;
  const [title, setTitle] = useState(o.title);
  const [description, setDescription] = useState(o.description);
  const [status, setStatus] = useState<WsOkrStatus>(o.status);
  const [parentId, setParentId] = useState(o.parentId ?? 'none');
  const [weight, setWeight] = useState<number | null>(o.weight);
  const [shown, setShown] = useState(false);
  const { choices, loading } = useParentOptions(o.periodKey, o.level, o.id, detail.parent);
  const left = detail.weight === null ? null : 100 - (detail.weight.assigned - o.weight);

  const save = useWrite(updateGoal, {
    invalidates: GOAL_READS,
    onDone: () => {
      toast.success(GOALS.form.saved);
      onDone();
    },
  });
  usePending(save.isPending, onPending);
  const refused = invalidFields(save.error);

  const titleError = (shown && title.trim() === '' ? GOALS.form.errors.title : undefined) ?? overLimit(title.trim(), WS_OKR_LIMITS.title);
  const descriptionError = overLimit(description, WS_OKR_LIMITS.description);
  const weightError = o.level === 'individual' && ((weight ?? 0) > (left ?? 100) || refused.includes('weight')) ? GOALS.form.errors.weight : undefined;
  const parentError = refused.includes('parentObjectiveId') ? GOALS.form.errors.parent : undefined;

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setShown(true);
    if (title.trim() === '' || titleError !== undefined || descriptionError !== undefined || (o.level === 'individual' && (weight ?? 0) > (left ?? 100))) return;
    const body: { -readonly [K in keyof WsOkrUpdateBody]: WsOkrUpdateBody[K] } = {};
    if (title.trim() !== o.title) body.title = title.trim();
    if (description !== o.description) body.description = description;
    if (status !== o.status) body.status = status;
    if (parentId !== (o.parentId ?? 'none')) body.parentObjectiveId = parentId === 'none' ? null : parentId;
    if (o.level === 'individual' && (weight ?? 0) !== o.weight) body.weight = weight ?? 0;
    if (Object.keys(body).length === 0) {
      onDone();
      return;
    }
    save.mutate({ id: o.id, body });
  };

  return (
    <form id={FORM_ID} className={styles.form} onSubmit={submit} noValidate>
      <TextField label={GOALS.form.titleField} description={GOALS.form.titleHelp} value={title} onChange={setTitle} isRequired autoFocus {...(titleError === undefined ? {} : { errorMessage: titleError })} />
      <TextArea label={GOALS.form.description} description={GOALS.form.descriptionHelp} value={description} onChange={setDescription} {...(descriptionError === undefined ? {} : { errorMessage: descriptionError })} />
      <Choice label={GOALS.form.status} value={status} options={STATUS_OPTIONS} onChange={(id) => setStatus(asStatus(id))} />
      {o.level === 'company' ? null : <ParentPicker choices={choices} value={parentId} onChange={setParentId} loading={loading} errorMessage={parentError} />}
      {o.level === 'individual' ? (
        <NumberField label={GOALS.form.weight} description={GOALS.form.weightHelp(left)} unit={GOALS.units.percent} min={0} max={100} value={weight} onChange={setWeight} {...(weightError === undefined ? {} : { errorMessage: weightError })} />
      ) : null}
      <Refusal error={save.error} />
    </form>
  );
}
