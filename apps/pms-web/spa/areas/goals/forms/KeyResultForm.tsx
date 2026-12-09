// Add a key result to a goal, or change one: what it measures, where it starts and where it must get to. The weight, the
// due date and the owner wait behind "More options", which opens itself when one of them has a message.
import { fromThousandths, toThousandths, WS_OKR_LIMITS, type WsOkrKeyResult, type WsOkrMetric, type WsOkrObjectiveDetail } from '@pms/contracts/api';
import { DateInput, NumberField, TextField, toast } from '@pms/ui';
import { type FormEvent, type ReactNode, useState } from 'react';
import { PersonPicker, type PickedPerson } from '../../../shared/PersonPicker.tsx';
import { invalidFields, useWrite } from '../../../shared/write.ts';
import { MoreOptions } from '../../_kit/parts.tsx';
import { Choice } from '../components/Choice.tsx';
import { Muted } from '../components/text.tsx';
import { Refusal } from '../components/Refusal.tsx';
import { GOALS } from '../copy.ts';
import { asMetric, METRIC_OPTIONS, unitLabel, unitValue } from '../options.ts';
import { GOAL_READS, saveKeyResult } from '../queries.ts';
import { FORM_ID, type FormProps, usePending } from './shared.ts';
import { overLimit } from './validation.ts';
import styles from './forms.module.css';

export function KeyResultForm({ detail, kr, onDone, onPending }: FormProps & { detail: WsOkrObjectiveDetail; kr: WsOkrKeyResult | null }): ReactNode {
  const o = detail.objective;
  const [title, setTitle] = useState(kr?.title ?? '');
  const [metric, setMetric] = useState<WsOkrMetric>(kr?.metric ?? 'number');
  const [unit, setUnit] = useState(kr?.metric === 'number' ? (kr.unit ?? '') : '');
  const [start, setStart] = useState<number | null>(kr === null ? 0 : fromThousandths(kr.startValue));
  const [target, setTarget] = useState<number | null>(kr === null ? null : fromThousandths(kr.targetValue));
  const [weight, setWeight] = useState<number | null>(kr === null ? 1 : fromThousandths(kr.weight));
  const [owner, setOwner] = useState<PickedPerson | null>(kr === null ? o.owner : kr.owner);
  const [due, setDue] = useState(kr?.dueOn ?? '');
  const [shown, setShown] = useState(false);
  const editing = kr !== null;

  const save = useWrite(saveKeyResult, {
    invalidates: GOAL_READS,
    onDone: () => {
      toast.success(editing ? GOALS.kr.saved : GOALS.kr.added);
      onDone();
    },
  });
  usePending(save.isPending, onPending);
  const refused = invalidFields(save.error);
  const numeric = metric !== 'boolean';
  const targetMissing = numeric && (target === null || target === start);

  const errors = {
    title: (shown && title.trim() === '' ? GOALS.kr.errors.title : undefined) ?? overLimit(title.trim(), WS_OKR_LIMITS.title),
    unit: metric === 'number' ? overLimit(unit.trim(), WS_OKR_LIMITS.unit) : undefined,
    target: (shown && targetMissing) || refused.includes('targetValue') ? GOALS.kr.errors.target : undefined,
    weight: shown && (weight === null || weight <= 0) ? GOALS.kr.errors.weight : undefined,
    owner: shown && owner === null ? GOALS.kr.errors.owner : undefined,
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setShown(true);
    if (title.trim() === '' || errors.title !== undefined || errors.unit !== undefined || targetMissing || weight === null || weight <= 0 || owner === null) return;
    const shared = { title: title.trim(), weight: toThousandths(weight), ownerPersonId: owner.id, dueOn: due === '' ? null : due };
    const measure = numeric ? { unit: unitValue(metric, unit), startValue: toThousandths(start ?? 0), targetValue: toThousandths(target ?? 0) } : {};
    save.mutate(kr === null ? { objectiveId: o.id, create: { ...shared, metric, ...measure } } : { keyResultId: kr.id, update: { ...shared, ...measure } });
  };

  const unitText = unitLabel(metric, unit);
  return (
    <form id={FORM_ID} className={styles.form} onSubmit={submit} noValidate>
      <TextField label={GOALS.kr.fields.title} description={GOALS.kr.fields.titleHelp} value={title} onChange={setTitle} isRequired autoFocus {...(errors.title === undefined ? {} : { errorMessage: errors.title })} />
      {editing ? <Muted as="p">{GOALS.kr.metricIs(GOALS.metrics[metric])}</Muted> : <Choice label={GOALS.kr.fields.metric} value={metric} options={METRIC_OPTIONS} onChange={(id) => setMetric(asMetric(id))} />}
      {metric === 'number' ? <TextField label={GOALS.kr.fields.unit} description={GOALS.kr.fields.unitHelp} value={unit} onChange={setUnit} {...(errors.unit === undefined ? {} : { errorMessage: errors.unit })} /> : null}
      {numeric ? (
        <div className={styles.pair}>
          <NumberField label={GOALS.kr.fields.start} value={start} onChange={setStart} {...(unitText === undefined ? {} : { unit: unitText })} />
          <NumberField label={GOALS.kr.fields.target} value={target} onChange={setTarget} isRequired {...(unitText === undefined ? {} : { unit: unitText })} {...(errors.target === undefined ? {} : { errorMessage: errors.target })} />
        </div>
      ) : (
        <Muted as="p">{GOALS.kr.milestone}</Muted>
      )}
      <MoreOptions label={GOALS.kr.more} forceOpen={errors.weight !== undefined || errors.owner !== undefined}>
        <div className={styles.pair}>
          <NumberField label={GOALS.kr.fields.weight} description={GOALS.kr.fields.weightHelp} value={weight} onChange={setWeight} min={0} step={0.5} {...(errors.weight === undefined ? {} : { errorMessage: errors.weight })} />
          <DateInput label={GOALS.kr.fields.due} description={GOALS.kr.fields.dueHelp} value={due} onChange={setDue} />
        </div>
        <PersonPicker label={GOALS.kr.fields.owner} value={owner} onChange={setOwner} isRequired {...(errors.owner === undefined ? {} : { errorMessage: errors.owner })} />
      </MoreOptions>
      <Refusal error={save.error} />
    </form>
  );
}
