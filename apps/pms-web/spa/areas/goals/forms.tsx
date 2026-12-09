// The forms inside the goal drawer: edit a goal, add or edit a key result, post a progress update, and return a goal with
// a note. Each is a `<form id={FORM_ID}>` whose submit button is in the drawer's footer (the kit's Drawer owns the
// footer), so the form reports whether its write is running through `onPending`. A refused write shows beside the
// button, and each field it names shows its own words.
import {
  fromThousandths,
  toThousandths,
  WS_OKR_ENDPOINTS,
  WS_OKR_LIMITS,
  type WsOkrKeyResult,
  type WsOkrKeyResultCreateBody,
  type WsOkrKeyResultUpdateBody,
  type WsOkrMetric,
  type WsOkrObjectiveDetail,
  type WsOkrStatus,
  type WsOkrUpdateBody,
} from '@pms/contracts/api';
import { Checkbox, DateInput, InlineMessage, NumberField, Select, SelectItem, TextArea, TextField, toast } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { MoreOptions } from '../_kit/parts.tsx';
import { PersonPicker, type PickedPerson } from '../../shared/PersonPicker.tsx';
import { invalidFields, useWrite, writeMessage } from '../../shared/write.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { GOALS } from './copy.ts';
import { formatValue } from './model.ts';
import { listQuery } from './queries.ts';
import { StatusPill } from './parts.tsx';
import styles from './goals.module.css';

/** The id the drawer's submit button points at (`form` attribute). */
export const FORM_ID = 'goal-form';

/**
 * The field's message when its text is over the contract's limit (counted as the server counts it), or undefined. What
 * was typed stays: the kit's fields never cut text, so the person sees how far over it is and trims it themselves.
 */
export const overLimit = (text: string, limit: number): string | undefined => (text.length > limit ? GOALS.tooLong(limit, text.length) : undefined);

/** What a goal write changes besides the goal page's own reads: the home dashboard shows goals too. */
export const GOAL_READS = [['goals'], ['home']] as const;

type Option = { readonly id: string; readonly name: string };

function Choice({ label, value, options, onChange, description }: { label: string; value: string; options: readonly Option[]; onChange: (id: string) => void; description?: string }): ReactNode {
  return (
    <Select<Option>
      label={label}
      items={options}
      value={value}
      {...(description === undefined ? {} : { description })}
      onChange={(key) => {
        if (key !== null) onChange(String(key));
      }}
    >
      {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
    </Select>
  );
}

export const STATUS_OPTIONS: readonly Option[] = [
  { id: 'on_track', name: GOALS.statuses.on_track },
  { id: 'at_risk', name: GOALS.statuses.at_risk },
  { id: 'off_track', name: GOALS.statuses.off_track },
];

const asStatus = (id: string): WsOkrStatus => (id === 'at_risk' || id === 'off_track' ? id : 'on_track');

const LEVEL_RANK = { company: 0, department: 1, individual: 2 } as const;

/** The goals a new or edited goal may align under: live, in the quarter, at a strictly higher level. */
export function useParentOptions(period: string, level: keyof typeof LEVEL_RANK, selfId: string | undefined, keep?: { id: string; title: string; level: keyof typeof LEVEL_RANK } | null): { options: Option[]; loading: boolean } {
  const { api } = useWorkspace();
  const read = useQuery({ ...listQuery(api, { view: 'all', period }), enabled: level !== 'company' });
  const found = (read.data?.items ?? [])
    .filter((item) => item.state === 'active' && item.id !== selfId && LEVEL_RANK[item.level] < LEVEL_RANK[level])
    .map((item) => ({ id: item.id, name: `${item.title} (${GOALS.levels[item.level]})` }));
  if (keep !== undefined && keep !== null && !found.some((option) => option.id === keep.id)) found.unshift({ id: keep.id, name: `${keep.title} (${GOALS.levels[keep.level]})` });
  return { options: [{ id: 'none', name: GOALS.form.noParent }, ...found], loading: read.isPending && level !== 'company' };
}

/** Tells the drawer whether this form's write is running, so its footer button shows it. */
function usePending(pending: boolean, onPending: (pending: boolean) => void): void {
  useEffect(() => {
    onPending(pending);
    return () => onPending(false);
  }, [pending, onPending]);
}

function Refusal({ error }: { error: unknown }): ReactNode {
  const message = writeMessage(error);
  return message === null ? null : (
    <InlineMessage variant="error" live>
      {message}
    </InlineMessage>
  );
}

// --- edit a goal ------------------------------------------------------------------------------------------------------

export interface FormProps {
  readonly onDone: () => void;
  readonly onPending: (pending: boolean) => void;
}

export function EditObjectiveForm({ detail, onDone, onPending }: FormProps & { detail: WsOkrObjectiveDetail }): ReactNode {
  const o = detail.objective;
  const [title, setTitle] = useState(o.title);
  const [description, setDescription] = useState(detail.objective.description);
  const [status, setStatus] = useState<WsOkrStatus>(o.status);
  const [parentId, setParentId] = useState(o.parentId ?? 'none');
  const [weight, setWeight] = useState<number | null>(o.weight);
  const [shown, setShown] = useState(false);
  const { options } = useParentOptions(o.periodKey, o.level, o.id, detail.parent);
  const left = detail.weight === null ? null : 100 - (detail.weight.assigned - o.weight);

  const save = useWrite(
    (api, body: WsOkrUpdateBody, idempotencyKey) => api.request(WS_OKR_ENDPOINTS['API-203'], { params: { id: o.id }, body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: GOAL_READS,
      onDone: () => {
        toast.success(GOALS.form.saved);
        onDone();
      },
    },
  );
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
    save.mutate(body);
  };

  return (
    <form id={FORM_ID} className={styles.form} onSubmit={submit} noValidate>
      <TextField label={GOALS.form.titleField} description={GOALS.form.titleHelp} value={title} onChange={setTitle} isRequired autoFocus {...(titleError === undefined ? {} : { errorMessage: titleError })} />
      <TextArea
        label={GOALS.form.description}
        description={GOALS.form.descriptionHelp}
        value={description}
        onChange={setDescription}
        {...(descriptionError === undefined ? {} : { errorMessage: descriptionError })}
      />
      <Choice label={GOALS.form.status} value={status} options={STATUS_OPTIONS} onChange={(id) => setStatus(asStatus(id))} />
      {o.level === 'company' ? null : (
        <Choice label={GOALS.form.parent} description={GOALS.form.parentHelp} value={parentId} options={options} onChange={setParentId} />
      )}
      {parentError === undefined ? null : <InlineMessage variant="error">{parentError}</InlineMessage>}
      {o.level === 'individual' ? (
        <NumberField label={GOALS.form.weight} description={GOALS.form.weightHelp(left)} unit="%" min={0} max={100} value={weight} onChange={setWeight} {...(weightError === undefined ? {} : { errorMessage: weightError })} />
      ) : null}
      <Refusal error={save.error} />
    </form>
  );
}

// --- a key result -----------------------------------------------------------------------------------------------------

const METRIC_OPTIONS: readonly Option[] = [
  { id: 'number', name: GOALS.metrics.number },
  { id: 'percent', name: GOALS.metrics.percent },
  { id: 'currency', name: GOALS.metrics.currency },
  { id: 'boolean', name: GOALS.metrics.boolean },
];
const asMetric = (id: string): WsOkrMetric => (id === 'percent' || id === 'currency' || id === 'boolean' ? id : 'number');

/** The unit a metric carries: a percent and a currency fix theirs; a number takes what the person typed. */
const unitOf = (metric: WsOkrMetric, typed: string): string | null => (metric === 'percent' ? '%' : metric === 'currency' ? 'INR' : metric === 'boolean' ? null : typed.trim() === '' ? null : typed.trim());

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

  const save = useWrite(
    (api, variables: { create: WsOkrKeyResultCreateBody } | { update: WsOkrKeyResultUpdateBody }, idempotencyKey) =>
      ('create' in variables
        ? api.request(WS_OKR_ENDPOINTS['API-207'], { params: { id: o.id }, body: variables.create, idempotencyKey })
        : api.request(WS_OKR_ENDPOINTS['API-208'], { params: { id: kr?.id ?? '' }, body: variables.update, idempotencyKey })
      ).then((answer) => answer.data),
    {
      invalidates: GOAL_READS,
      onDone: () => {
        toast.success(editing ? GOALS.kr.saved : GOALS.kr.added);
        onDone();
      },
    },
  );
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
    if (editing) {
      save.mutate({ update: { ...shared, ...(numeric ? { unit: unitOf(metric, unit), startValue: toThousandths(start ?? 0), targetValue: toThousandths(target ?? 0) } : {}) } });
      return;
    }
    save.mutate({ create: { ...shared, metric, ...(numeric ? { unit: unitOf(metric, unit), startValue: toThousandths(start ?? 0), targetValue: toThousandths(target ?? 0) } : {}) } });
  };

  const unitLabel = metric === 'percent' ? '%' : metric === 'currency' ? 'INR' : unit === '' ? undefined : unit;
  return (
    <form id={FORM_ID} className={styles.form} onSubmit={submit} noValidate>
      <TextField label={GOALS.kr.fields.title} description={GOALS.kr.fields.titleHelp} value={title} onChange={setTitle} isRequired autoFocus {...(errors.title === undefined ? {} : { errorMessage: errors.title })} />
      {editing ? (
        <p className={styles.muted}>
          {GOALS.kr.fields.metric}: {GOALS.metrics[metric]}
        </p>
      ) : (
        <Choice label={GOALS.kr.fields.metric} value={metric} options={METRIC_OPTIONS} onChange={(id) => setMetric(asMetric(id))} />
      )}
      {metric === 'number' ? (
        <TextField
          label={GOALS.kr.fields.unit}
          description={GOALS.kr.fields.unitHelp}
          value={unit}
          onChange={setUnit}
          {...(errors.unit === undefined ? {} : { errorMessage: errors.unit })}
        />
      ) : null}
      {numeric ? (
        <div className={styles.pair}>
          <NumberField label={GOALS.kr.fields.start} value={start} onChange={setStart} {...(unitLabel === undefined ? {} : { unit: unitLabel })} />
          <NumberField label={GOALS.kr.fields.target} value={target} onChange={setTarget} isRequired {...(unitLabel === undefined ? {} : { unit: unitLabel })} {...(errors.target === undefined ? {} : { errorMessage: errors.target })} />
        </div>
      ) : (
        <p className={styles.muted}>{GOALS.kr.milestone}</p>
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

// --- a progress update ------------------------------------------------------------------------------------------------

export function UpdateForm({ kr, onDone, onPending }: FormProps & { kr: WsOkrKeyResult }): ReactNode {
  const [value, setValue] = useState<number | null>(fromThousandths(kr.currentValue));
  const [done, setDone] = useState(kr.currentValue >= 1000);
  const [status, setStatus] = useState<WsOkrStatus>(kr.status ?? 'on_track');
  const [note, setNote] = useState('');
  const [shown, setShown] = useState(false);
  const boolean = kr.metric === 'boolean';

  const noteError = overLimit(note.trim(), WS_OKR_LIMITS.note);
  const save = useWrite(
    (api, body: { value: number; status: WsOkrStatus; note?: string }, idempotencyKey) =>
      api.request(WS_OKR_ENDPOINTS['API-210'], { params: { id: kr.id }, body, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: GOAL_READS,
      onDone: () => {
        toast.success(GOALS.update.done);
        onDone();
      },
    },
  );
  usePending(save.isPending, onPending);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    setShown(true);
    if ((!boolean && value === null) || noteError !== undefined) return;
    save.mutate({ value: boolean ? (done ? 1000 : 0) : toThousandths(value ?? 0), status, ...(note.trim() === '' ? {} : { note: note.trim() }) });
  };

  const unit = kr.metric === 'percent' ? '%' : kr.metric === 'currency' ? 'INR' : kr.unit;
  return (
    <form id={FORM_ID} className={styles.form} onSubmit={submit} noValidate>
      <p className={styles.muted}>{GOALS.update.last(formatValue(kr.metric, kr.unit, kr.currentValue), formatValue(kr.metric, kr.unit, kr.targetValue))}</p>
      {boolean ? (
        <Checkbox label={GOALS.update.milestoneDone} description={GOALS.update.doneHelp} isSelected={done} onChange={setDone} />
      ) : (
        <NumberField
          label={GOALS.update.currentValue}
          value={value}
          onChange={setValue}
          isRequired
          autoFocus
          {...(unit === null ? {} : { unit })}
          {...(shown && value === null ? { errorMessage: GOALS.update.errors.value } : {})}
        />
      )}
      <Choice label={GOALS.update.status} value={status} options={STATUS_OPTIONS} onChange={(id) => setStatus(asStatus(id))} />
      <TextArea
        label={GOALS.update.note}
        description={GOALS.update.noteHelp}
        value={note}
        onChange={setNote}
        {...(noteError === undefined ? {} : { errorMessage: noteError })}
      />
      <Refusal error={save.error} />
    </form>
  );
}

// --- return a goal ----------------------------------------------------------------------------------------------------

export function ReturnForm({ id, onDone, onPending }: FormProps & { id: string }): ReactNode {
  const [note, setNote] = useState('');
  const [shown, setShown] = useState(false);
  const save = useWrite(
    (api, body: { note: string }, idempotencyKey) =>
      api.request(WS_OKR_ENDPOINTS['API-205'], { params: { id }, body: { decision: 'return', note: body.note }, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: GOAL_READS,
      onDone: () => {
        toast.success(GOALS.approvals.returnedToast, { description: GOALS.approvals.returnedBody });
        onDone();
      },
    },
  );
  usePending(save.isPending, onPending);
  const noteError = (shown && note.trim() === '' ? GOALS.approvals.needNote : undefined) ?? overLimit(note.trim(), WS_OKR_LIMITS.decisionNote);
  return (
    <form
      id={FORM_ID}
      className={styles.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setShown(true);
        if (note.trim() !== '' && overLimit(note.trim(), WS_OKR_LIMITS.decisionNote) === undefined) save.mutate({ note: note.trim() });
      }}
    >
      <p className={styles.muted}>{GOALS.approvals.returnBody}</p>
      <TextArea
        label={GOALS.approvals.returnNote}
        description={GOALS.approvals.returnNoteHelp}
        value={note}
        onChange={setNote}
        isRequired
        autoFocus
        {...(noteError === undefined ? {} : { errorMessage: noteError })}
      />
      <Refusal error={save.error} />
    </form>
  );
}

/** A status chip beside a key result's latest update, or the words for none yet. */
export function LatestStatus({ status }: { status: WsOkrStatus | null }): ReactNode {
  return status === null ? <span className={styles.muted}>{GOALS.kr.noUpdate}</span> : <StatusPill status={status} />;
}
