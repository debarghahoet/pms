// The state of the target form: the values, what is wrong with them, and the write. `create` sets a target for the people
// passed to `submit`; `edit` changes the one `targetId`. ./TargetFields.tsx draws the fields, and the overlay that shows them
// (the create drawer, the target's own drawer) places the buttons.
import { WS_TARGET_MAX_SUBJECTS } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { useState } from 'react';
import { istToday } from '../../../format.ts';
import { ApiError } from '../../../apiClient.ts';
import { invalidFields, useWrite, writeMessage } from '../../../shared/write.ts';
import { TARGETS } from '../copy.ts';
import { createTargets, updateTarget, WRITE_REFRESH } from '../queries.ts';
import { periodPresets } from './periods.ts';
import { bodyOf, checkValues, type TargetErrors, type TargetValues } from './targetValues.ts';

/** The two groups of fields a stepped form checks one after the other. */
export type TargetPart = 'what' | 'when';

export interface TargetForm {
  readonly values: TargetValues;
  readonly set: <K extends keyof TargetValues>(key: K, value: TargetValues[K]) => void;
  /** Chooses a period preset, or `custom` to type the dates. */
  readonly preset: (key: TargetValues['period']) => void;
  /** What is wrong, by field: the person's own mistakes, and what the server refused. */
  readonly errors: TargetErrors;
  /** A refusal the server gave that no field names. */
  readonly message: string | null;
  /** Checks one step's fields and shows what is wrong beside them: true when the step is good to leave. */
  readonly validate: (part: TargetPart) => boolean;
  readonly submit: (subjects?: readonly string[]) => void;
  readonly reset: () => void;
  readonly isPending: boolean;
}

/** The reason the server gave for refusing the goal (`details.code`), or the one sentence for a reason this build does not know. */
function refusalCode(error: unknown): keyof typeof TARGETS.form.errors.goal {
  const code = error instanceof ApiError && typeof error.details === 'object' && error.details !== null ? (error.details as { code?: unknown }).code : undefined;
  return typeof code === 'string' && code in TARGETS.form.errors.goal ? (code as keyof typeof TARGETS.form.errors.goal) : 'other';
}

const FIELDS_OF: Record<TargetPart, readonly (keyof TargetErrors)[]> = { what: ['metric', 'target'], when: ['label', 'dates'] };

export function useTargetForm(kind: 'create' | 'edit', targetId: string | undefined, initial: TargetValues, onDone: (ids: readonly string[]) => void): TargetForm {
  const today = istToday();
  // What the person has changed, or null: until they change something the form shows `initial`, so an edit form opened before
  // its target has arrived fills in when it does, and nothing needs an effect to copy it over.
  const [draft, setDraft] = useState<TargetValues | null>(null);
  const values = draft ?? initial;
  const [errors, setErrors] = useState<TargetErrors>({});

  const save = useWrite(
    (api, variables: { subjects: readonly string[]; values: TargetValues & { targetValue: number } }, idempotencyKey) =>
      kind === 'edit' && targetId !== undefined
        ? updateTarget(api, { id: targetId, body: bodyOf(variables.values) }, idempotencyKey)
        : createTargets(api, { body: bodyOf(variables.values), subjects: variables.subjects }, idempotencyKey),
    {
      invalidates: WRITE_REFRESH,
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
    setErrors(found);
    // the create drawer has already said who is missing, beside the people it lists (its first step)
    const noPeople = kind === 'create' && (subjects.length < 1 || subjects.length > WS_TARGET_MAX_SUBJECTS);
    if (Object.keys(found).length > 0 || noPeople || values.targetValue === null) return;
    save.mutate({ subjects, values: { ...values, targetValue: values.targetValue } });
  };

  const validate = (part: TargetPart): boolean => {
    const found = checkValues(values);
    const mine = FIELDS_OF[part];
    const others = FIELDS_OF[part === 'what' ? 'when' : 'what'];
    setErrors((current) => {
      const next: TargetErrors = {};
      for (const key of others) if (current[key] !== undefined) next[key] = current[key];
      for (const key of mine) if (found[key] !== undefined) next[key] = found[key];
      return next;
    });
    return mine.every((key) => found[key] === undefined);
  };

  const server = invalidFields(save.error);
  const goalRefusal = server.includes('objectiveId') ? refusalCode(save.error) : null;
  const serverErrors: TargetErrors = {
    ...(server.includes('periodTo') || server.includes('periodFrom') ? { dates: TARGETS.form.errors.dates } : {}),
    ...(goalRefusal === null ? {} : { goal: TARGETS.form.errors.goal[goalRefusal] }),
    ...(server.includes('subjectPersonIds') || server.includes('metricName') ? { exists: kind === 'edit' ? TARGETS.form.errors.existsEdit : TARGETS.form.errors.exists } : {}),
  };
  return {
    values,
    set: (key, value) => setDraft({ ...values, [key]: value }),
    preset: (key) => {
      const chosen = periodPresets(today).find((candidate) => candidate.key === key);
      setDraft(chosen ? { ...values, period: key, periodLabel: chosen.label, periodFrom: chosen.from, periodTo: chosen.to } : { ...values, period: 'custom' });
    },
    errors: { ...serverErrors, ...errors },
    message: writeMessage(save.error),
    validate,
    submit,
    reset,
    isPending: save.isPending,
  };
}
