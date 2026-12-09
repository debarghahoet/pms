// The targets area's forms: add an entry (a dialog from a card or a row, and inline in a target's drawer), set a target for
// several people (a drawer) and edit one (inline in the target's drawer), and the confirmation that archives one. Each form
// is a hook that owns its fields, its checks and its write, so the overlay that shows it only places the buttons.
import {
  toThousandths,
  WS_TARGET_MAX_SUBJECTS,
  WS_TARGETS_ENDPOINTS,
  type WsTarget,
  type WsTargetUnit,
} from '@pms/contracts/api';
import { Button, Checkbox, CheckboxGroup, DateInput, Dialog, Drawer, InlineMessage, NumberField, Select, SelectItem, SkeletonBar, TextArea, TextField, toast } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { formatDate, istToday } from '../../format.ts';
import { invalidFields, useWrite, writeMessage } from '../../shared/write.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { viewOnlyProps } from '../../shared/viewAs/index.ts';
import { TARGETS } from './copy.ts';
import { periodIsValid, type PeriodPreset, periodPresets } from './model.ts';
import { subjectsQuery } from './queries.ts';
import styles from './targets.module.css';

const MAX_ENTRY_UNITS = 100_000_000;
const MAX_TARGET_UNITS = 1_000_000_000;

// ---------------------------------------------------------------------------------------------------------------
// A choice from a short list

interface Option<T extends string> {
  readonly id: T;
  readonly name: string;
}

function Choice<T extends string>({ label, value, onChange, options, description }: { label: string; value: T; onChange: (value: T) => void; options: readonly Option<T>[]; description?: string }): ReactNode {
  return (
    <Select<Option<T>>
      label={label}
      items={options}
      value={value}
      {...(description === undefined ? {} : { description })}
      onChange={(key) => {
        const chosen = options.find((option) => option.id === key);
        if (chosen) onChange(chosen.id);
      }}
    >
      {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
    </Select>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Add an entry

const clampDate = (target: Pick<WsTarget, 'periodFrom' | 'periodTo'>, today: string): string => (today < target.periodFrom ? target.periodFrom : today > target.periodTo ? target.periodTo : today);

/**
 * The entry form for one of `targets` (a card's or a row's own, or the page's current ones): its fields as an element, a
 * `submit`, and `isPending`. The date starts at today, inside the period; a value is zero or more, in the target's unit.
 */
export function useEntryForm(targets: readonly WsTarget[], initialId: string | undefined, onSaved: () => void) {
  const today = istToday();
  const [pickedId, setPickedId] = useState(initialId);
  const [date, setDate] = useState<string | null>(null);
  const [value, setValue] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'target' | 'date' | 'value' | 'note', string>>>({});
  const target = targets.find((candidate) => candidate.id === pickedId) ?? targets[0];

  const save = useWrite(
    (api, variables: { id: string; entryOn: string; value: number; note: string }, idempotencyKey) =>
      api
        .request(WS_TARGETS_ENDPOINTS['API-227'], { params: { id: variables.id }, body: { entryOn: variables.entryOn, value: toThousandths(variables.value), note: variables.note }, idempotencyKey })
        .then((answer) => answer.data),
    {
      invalidates: [['targets'], ['home']],
      onDone: (saved) => {
        toast.success(saved.replaced ? TARGETS.entry.replaced : TARGETS.entry.saved);
        setValue(null);
        setNote('');
        setDate(null);
        onSaved();
      },
    },
  );

  const effectiveDate = date ?? (target ? clampDate(target, today) : today);
  const reset = (): void => {
    setDate(null);
    setValue(null);
    setNote('');
    setErrors({});
    save.reset();
  };

  const submit = (): void => {
    const found: typeof errors = {};
    if (target === undefined) found.target = TARGETS.entry.errors.target;
    else if (effectiveDate < target.periodFrom || effectiveDate > target.periodTo || effectiveDate > today) found.date = TARGETS.entry.errors.date;
    if (value === null || value < 0 || value > MAX_ENTRY_UNITS) found.value = TARGETS.entry.errors.value;
    if (note.length > 500) found.note = TARGETS.entry.errors.note;
    setErrors(found);
    if (target === undefined || value === null || Object.keys(found).length > 0) return;
    save.mutate({ id: target.id, entryOn: effectiveDate, value, note: note.trim() });
  };

  const server = invalidFields(save.error);
  const message = writeMessage(save.error);
  const fields = (
    <div className={styles.form}>
      {targets.length > 1 ? (
        <Choice
          label={TARGETS.entry.target}
          value={target?.id ?? ''}
          options={targets.map((candidate) => ({ id: candidate.id, name: `${candidate.metricName} · ${candidate.periodLabel}` }))}
          onChange={(id) => {
            setPickedId(id);
            setDate(null);
          }}
        />
      ) : null}
      {target ? (
        <>
          <DateInput
            label={TARGETS.entry.date}
            value={effectiveDate}
            onChange={setDate}
            min={target.periodFrom}
            max={target.periodTo < today ? target.periodTo : today}
            description={TARGETS.entry.dateRange(formatDate(target.periodFrom), formatDate(target.periodTo < today ? target.periodTo : today))}
            {...(errors.date ? { errorMessage: errors.date } : server.includes('entryOn') ? { errorMessage: TARGETS.entry.errors.date } : {})}
          />
          <NumberField
            label={TARGETS.entry.value}
            value={value}
            onChange={setValue}
            min={0}
            step={0.01}
            {...(TARGETS.entry.valueUnit[target.unit] === '' ? {} : { unit: TARGETS.entry.valueUnit[target.unit] })}
            {...(errors.value ? { errorMessage: errors.value } : {})}
          />
          <TextArea label={TARGETS.entry.note} description={TARGETS.entry.noteHelp} value={note} onChange={setNote} {...(errors.note ? { errorMessage: errors.note } : {})} />
        </>
      ) : null}
      {errors.target ? <InlineMessage variant="error" live>{errors.target}</InlineMessage> : null}
      {message ? <InlineMessage variant="error" live>{message}</InlineMessage> : null}
    </div>
  );
  return { fields, submit, reset, isPending: save.isPending, target };
}

/** Add an entry in a dialog over the page: from a card, a row's menu, or the header (then with a list to choose a target from). */
export function EntryDialog({ targets, initialId, onClose, viewOnly }: { targets: readonly WsTarget[]; initialId?: string | undefined; onClose: () => void; viewOnly: boolean }): ReactNode {
  const form = useEntryForm(targets, initialId, onClose);
  return (
    <Dialog
      variant="form"
      title={TARGETS.entry.title}
      {...(form.target ? { description: TARGETS.entry.description(form.target.metricName, form.target.periodLabel) } : {})}
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      isKeyboardDismissDisabled={form.isPending}
      actions={
        <>
          <Button slot="close">{TARGETS.entry.cancel}</Button>
          <Button variant="primary" isPending={form.isPending} pendingLabel={TARGETS.entry.saving} onPress={form.submit} {...viewOnlyProps(viewOnly)}>
            {TARGETS.entry.save}
          </Button>
        </>
      }
    >
      {form.fields}
    </Dialog>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// A target's definition

export interface TargetValues {
  metricName: string;
  unit: WsTargetUnit;
  direction: WsTarget['direction'];
  aggregation: WsTarget['aggregation'];
  cadence: WsTarget['cadence'];
  period: PeriodPreset['key'] | 'custom';
  periodLabel: string;
  periodFrom: string;
  periodTo: string;
  targetValue: number | null;
}

/** A new target's defaults: this month, a number, higher is better, the sum of daily entries. */
export function newValues(today: string): TargetValues {
  const [month] = periodPresets(today);
  return {
    metricName: '',
    unit: 'number',
    direction: 'higher',
    aggregation: 'sum',
    cadence: 'daily',
    period: 'month',
    periodLabel: month?.label ?? '',
    periodFrom: month?.from ?? today,
    periodTo: month?.to ?? today,
    targetValue: null,
  };
}

export const valuesOf = (target: WsTarget): TargetValues => ({
  metricName: target.metricName,
  unit: target.unit,
  direction: target.direction,
  aggregation: target.aggregation,
  cadence: target.cadence,
  period: 'custom',
  periodLabel: target.periodLabel,
  periodFrom: target.periodFrom,
  periodTo: target.periodTo,
  targetValue: target.targetValue / 1000,
});

type TargetErrors = Partial<Record<'people' | 'metric' | 'target' | 'label' | 'dates' | 'exists' | 'archived', string>>;

function checkValues(values: TargetValues): TargetErrors {
  const errors: TargetErrors = {};
  const metric = values.metricName.trim();
  if (metric === '' || metric.length > 120) errors.metric = TARGETS.form.errors.metric;
  if (values.targetValue === null || !(values.targetValue > 0) || values.targetValue > MAX_TARGET_UNITS) errors.target = TARGETS.form.errors.target;
  const label = values.periodLabel.trim();
  if (label === '' || label.length > 40) errors.label = TARGETS.form.errors.label;
  if (!periodIsValid(values.periodFrom, values.periodTo)) errors.dates = TARGETS.form.errors.dates;
  return errors;
}

const bodyOf = (values: TargetValues & { targetValue: number }) => ({
  metricName: values.metricName.trim(),
  unit: values.unit,
  direction: values.direction,
  aggregation: values.aggregation,
  cadence: values.cadence,
  periodLabel: values.periodLabel.trim(),
  periodFrom: values.periodFrom,
  periodTo: values.periodTo,
  targetValue: toThousandths(values.targetValue),
});

/**
 * The target form: `kind` create sets a target for the people passed to `submit`; edit changes the one `targetId`. Its fields
 * are an element, with the period as a preset until the person asks for dates of their own.
 */
export function useTargetForm(kind: 'create' | 'edit', targetId: string | undefined, initial: TargetValues, onDone: (ids: readonly string[]) => void) {
  const today = istToday();
  // What the person has changed, or null: until they change something the form shows `initial`, so an edit form opened before
  // its target has arrived fills in when it does, and nothing needs an effect to copy it over.
  const [draft, setDraft] = useState<TargetValues | null>(null);
  const values = draft ?? initial;
  const [errors, setErrors] = useState<TargetErrors>({});
  const set = <K extends keyof TargetValues>(key: K, value: TargetValues[K]): void => setDraft({ ...values, [key]: value });

  const save = useWrite(
    async (api, variables: { subjects: readonly string[]; values: TargetValues & { targetValue: number } }, idempotencyKey) => {
      if (kind === 'edit' && targetId !== undefined) {
        const saved = await api.request(WS_TARGETS_ENDPOINTS['API-225'], { params: { id: targetId }, body: bodyOf(variables.values), idempotencyKey });
        return [saved.data.id];
      }
      const created = await api.request(WS_TARGETS_ENDPOINTS['API-224'], { body: { ...bodyOf(variables.values), subjectPersonIds: [...variables.subjects] }, idempotencyKey });
      return created.data.ids;
    },
    {
      invalidates: [['targets'], ['home']],
      onDone: (ids) => {
        toast.success(kind === 'edit' ? TARGETS.form.saved : TARGETS.form.created(ids.length));
        setDraft(null);
        onDone(ids);
      },
    },
  );

  const reset = (): void => {
    setDraft(null);
    setErrors({});
    save.reset();
  };

  const submit = (subjects: readonly string[] = []): void => {
    const found = checkValues(values);
    if (kind === 'create' && (subjects.length < 1 || subjects.length > WS_TARGET_MAX_SUBJECTS)) found.people = TARGETS.form.errors.people;
    setErrors(found);
    if (Object.keys(found).length > 0 || values.targetValue === null) return;
    save.mutate({ subjects, values: { ...values, targetValue: values.targetValue } });
  };

  const server = invalidFields(save.error);
  const serverErrors: TargetErrors = {
    ...(server.includes('periodTo') || server.includes('periodFrom') ? { dates: TARGETS.form.errors.dates } : {}),
    ...(server.includes('subjectPersonIds') || server.includes('metricName') ? { exists: kind === 'edit' ? TARGETS.form.errors.existsEdit : TARGETS.form.errors.exists } : {}),
  };
  const shown = { ...serverErrors, ...errors };
  const message = writeMessage(save.error);
  const preset = (key: TargetValues['period']): void => {
    const chosen = periodPresets(today).find((candidate) => candidate.key === key);
    setDraft(chosen ? { ...values, period: key, periodLabel: chosen.label, periodFrom: chosen.from, periodTo: chosen.to } : { ...values, period: 'custom' });
  };

  const fields = (
    <>
      <TextField label={TARGETS.form.metric} description={TARGETS.form.metricHelp} value={values.metricName} onChange={(value) => set('metricName', value)} isRequired {...(shown.metric ? { errorMessage: shown.metric } : {})} />
      <div className={styles.pair}>
        <Choice<WsTargetUnit> label={TARGETS.form.unit} value={values.unit} onChange={(value) => set('unit', value)} options={[{ id: 'number', name: TARGETS.unit.number }, { id: 'currency', name: TARGETS.unit.currency }, { id: 'percent', name: TARGETS.unit.percent }]} />
        <NumberField
          label={TARGETS.form.target}
          value={values.targetValue}
          onChange={(value) => set('targetValue', value)}
          min={0}
          step={0.01}
          isRequired
          {...(TARGETS.entry.valueUnit[values.unit] === '' ? {} : { unit: TARGETS.entry.valueUnit[values.unit] })}
          {...(shown.target ? { errorMessage: shown.target } : {})}
        />
      </div>
      <div className={styles.pair}>
        <Choice<WsTarget['direction']> label={TARGETS.form.direction} value={values.direction} onChange={(value) => set('direction', value)} options={[{ id: 'higher', name: TARGETS.direction.higher }, { id: 'lower', name: TARGETS.direction.lower }]} />
        <Choice<WsTarget['aggregation']> label={TARGETS.form.aggregation} value={values.aggregation} onChange={(value) => set('aggregation', value)} options={[{ id: 'sum', name: TARGETS.aggregation.sum }, { id: 'average', name: TARGETS.aggregation.average }, { id: 'latest', name: TARGETS.aggregation.latest }]} />
      </div>
      <div className={styles.pair}>
        <Choice<WsTarget['cadence']> label={TARGETS.form.cadence} value={values.cadence} onChange={(value) => set('cadence', value)} options={[{ id: 'daily', name: TARGETS.cadence.daily }, { id: 'weekly', name: TARGETS.cadence.weekly }, { id: 'monthly', name: TARGETS.cadence.monthly }]} />
        <Choice<TargetValues['period']>
          label={TARGETS.form.period}
          value={values.period}
          onChange={preset}
          options={[
            { id: 'month', name: TARGETS.form.periods.month },
            { id: 'nextMonth', name: TARGETS.form.periods.nextMonth },
            { id: 'quarter', name: TARGETS.form.periods.quarter },
            { id: 'custom', name: TARGETS.form.periods.custom },
          ]}
        />
      </div>
      {values.period === 'custom' ? (
        <>
          <TextField label={TARGETS.form.periodLabel} value={values.periodLabel} onChange={(value) => set('periodLabel', value)} isRequired {...(shown.label ? { errorMessage: shown.label } : {})} />
          <div className={styles.pair}>
            <DateInput label={TARGETS.form.periodFrom} value={values.periodFrom} onChange={(value) => set('periodFrom', value)} isRequired {...(shown.dates ? { errorMessage: shown.dates } : {})} />
            <DateInput label={TARGETS.form.periodTo} value={values.periodTo} onChange={(value) => set('periodTo', value)} isRequired description={TARGETS.form.periodRange} />
          </div>
        </>
      ) : shown.dates ? (
        <InlineMessage variant="error" live>{shown.dates}</InlineMessage>
      ) : null}
      {shown.exists ? <InlineMessage variant="error" live>{shown.exists}</InlineMessage> : null}
      {message && !shown.exists && !shown.dates ? <InlineMessage variant="error" live>{message}</InlineMessage> : null}
    </>
  );
  return { fields, errors: shown, submit, reset, isPending: save.isPending, values };
}

/** The people to set a target for: a searchable list with a tick for each, read when the form opens. */
function PeopleChooser({ value, onChange, errorMessage }: { value: readonly string[]; onChange: (ids: string[]) => void; errorMessage: string | undefined }): ReactNode {
  const { api } = useWorkspace();
  const people = useQuery(subjectsQuery(api));
  const [search, setSearch] = useState('');
  const needle = search.trim().toLocaleLowerCase();
  const shown = (people.data?.items ?? []).filter((person) => needle === '' || person.displayName.toLocaleLowerCase().includes(needle));
  return (
    <div className={styles.form}>
      <TextField type="search" label={TARGETS.form.search} value={search} onChange={setSearch} />
      <CheckboxGroup
        label={TARGETS.form.people}
        description={`${TARGETS.form.peopleHelp(WS_TARGET_MAX_SUBJECTS)} ${TARGETS.form.selected(value.length)}.`}
        value={[...value]}
        onChange={onChange}
        {...(errorMessage ? { errorMessage } : {})}
      >
        <div className={styles.people}>
          {people.isError ? (
            <InlineMessage variant="error" actions={<Button size="sm" onPress={() => void people.refetch()}>{TARGETS.tryAgain}</Button>}>
              {TARGETS.failed}
            </InlineMessage>
          ) : people.isPending ? (
            <>
              <SkeletonBar width="60%" />
              <SkeletonBar width="45%" />
              <SkeletonBar width="55%" />
            </>
          ) : people.data.items.length === 0 ? (
            <p className={styles.muted}>{TARGETS.form.noPeople}</p>
          ) : shown.length === 0 ? (
            <p className={styles.muted}>{TARGETS.form.noMatch}</p>
          ) : (
            shown.map((person) => <Checkbox key={person.id} value={person.id} label={person.displayName} {...(person.designation ? { description: person.designation } : {})} />)
          )}
        </div>
      </CheckboxGroup>
    </div>
  );
}

/** Set a target for one or more people, in a drawer over the page. */
export function CreateTargetDrawer({ onClose, viewOnly }: { onClose: () => void; viewOnly: boolean }): ReactNode {
  const [subjects, setSubjects] = useState<string[]>([]);
  const form = useTargetForm('create', undefined, newValues(istToday()), onClose);
  return (
    <Drawer
      title={TARGETS.form.createTitle}
      description={TARGETS.form.createDescription}
      size="lg"
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      isDismissable={!form.isPending}
      isKeyboardDismissDisabled={form.isPending}
      footer={
        <>
          <Button slot="close">{TARGETS.form.cancel}</Button>
          <Button variant="primary" isPending={form.isPending} pendingLabel={TARGETS.form.creating} onPress={() => form.submit(subjects)} {...viewOnlyProps(viewOnly)}>
            {TARGETS.form.create}
          </Button>
        </>
      }
    >
      <div className={styles.form}>
        <PeopleChooser value={subjects} onChange={setSubjects} errorMessage={form.errors.people} />
        {form.fields}
      </div>
    </Drawer>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Archive

/** Asks before archiving a target: it leaves the lists and takes no more entries, and keeps what it has. */
export function ArchiveDialog({ target, onClose, viewOnly }: { target: WsTarget; onClose: () => void; viewOnly: boolean }): ReactNode {
  const archive = useWrite(
    (api, id: string, idempotencyKey) => api.request(WS_TARGETS_ENDPOINTS['API-226'], { params: { id }, body: {}, idempotencyKey }).then((answer) => answer.data),
    {
      invalidates: [['targets'], ['home']],
      onDone: () => {
        toast.success(TARGETS.archive.done);
        onClose();
      },
    },
  );
  const message = writeMessage(archive.error);
  return (
    <Dialog
      variant="confirm"
      title={TARGETS.archive.title(target.metricName)}
      description={TARGETS.archive.body}
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      isKeyboardDismissDisabled={archive.isPending}
      actions={
        <>
          <Button slot="close" autoFocus>
            {TARGETS.archive.keep}
          </Button>
          <Button variant="danger" isPending={archive.isPending} pendingLabel={TARGETS.archive.archiving} onPress={() => archive.mutate(target.id)} {...viewOnlyProps(viewOnly)}>
            {TARGETS.archive.confirm}
          </Button>
        </>
      }
    >
      {message ? <InlineMessage variant="error" live>{message}</InlineMessage> : null}
    </Dialog>
  );
}
