// Post a progress update on a key result: the new value (or done, for a milestone), how it is going, and a note.
import { fromThousandths, toThousandths, WS_OKR_LIMITS, type WsOkrKeyResult, type WsOkrStatus } from '@pms/contracts/api';
import { Checkbox, NumberField, TextArea, toast } from '@pms/ui';
import { type FormEvent, type ReactNode, useState } from 'react';
import { useWrite } from '../../../shared/write.ts';
import { Choice } from '../components/Choice.tsx';
import { Muted } from '../components/text.tsx';
import { Refusal } from '../components/Refusal.tsx';
import { GOALS } from '../copy.ts';
import { formatValue } from '../model.ts';
import { asStatus, STATUS_OPTIONS, unitLabel } from '../options.ts';
import { GOAL_READS, postProgress } from '../queries.ts';
import { FORM_ID, type FormProps, usePending } from './shared.ts';
import { overLimit } from './validation.ts';
import styles from './forms.module.css';

export function UpdateForm({ kr, onDone, onPending }: FormProps & { kr: WsOkrKeyResult }): ReactNode {
  const [value, setValue] = useState<number | null>(fromThousandths(kr.currentValue));
  const [done, setDone] = useState(kr.currentValue >= 1000);
  const [status, setStatus] = useState<WsOkrStatus>(kr.status ?? 'on_track');
  const [note, setNote] = useState('');
  const [shown, setShown] = useState(false);
  const boolean = kr.metric === 'boolean';

  const noteError = overLimit(note.trim(), WS_OKR_LIMITS.note);
  const save = useWrite(postProgress, {
    invalidates: GOAL_READS,
    onDone: () => {
      toast.success(GOALS.update.done);
      onDone();
    },
  });
  usePending(save.isPending, onPending);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setShown(true);
    if ((!boolean && value === null) || noteError !== undefined) return;
    save.mutate({ keyResultId: kr.id, body: { value: boolean ? (done ? 1000 : 0) : toThousandths(value ?? 0), status, ...(note.trim() === '' ? {} : { note: note.trim() }) } });
  };

  const unit = unitLabel(kr.metric, kr.unit);
  return (
    <form id={FORM_ID} className={styles.form} onSubmit={submit} noValidate>
      <Muted as="p">{GOALS.update.last(formatValue(kr.metric, kr.unit, kr.currentValue), formatValue(kr.metric, kr.unit, kr.targetValue))}</Muted>
      {boolean ? (
        <Checkbox label={GOALS.update.milestoneDone} description={GOALS.update.doneHelp} isSelected={done} onChange={setDone} autoFocus />
      ) : (
        <NumberField
          label={GOALS.update.currentValue}
          value={value}
          onChange={setValue}
          isRequired
          autoFocus
          {...(unit === undefined ? {} : { unit })}
          {...(shown && value === null ? { errorMessage: GOALS.update.errors.value } : {})}
        />
      )}
      <Choice label={GOALS.update.status} value={status} options={STATUS_OPTIONS} onChange={(id) => setStatus(asStatus(id))} />
      <TextArea label={GOALS.update.note} description={GOALS.update.noteHelp} value={note} onChange={setNote} {...(noteError === undefined ? {} : { errorMessage: noteError })} />
      <Refusal error={save.error} />
    </form>
  );
}
