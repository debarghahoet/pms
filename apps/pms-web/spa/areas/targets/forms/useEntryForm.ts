// The state of the entry form for one of the targets it is given: what is typed, what is wrong with it, and the write.
// ./EntryFields.tsx draws it; the overlay that shows it (a dialog, or the target's drawer) places the buttons.
import { toThousandths, type WsTarget } from '@pms/contracts/api';
import { toast } from '@pms/ui';
import { useState } from 'react';
import { istToday } from '../../../format.ts';
import { invalidFields, useWrite, writeMessage } from '../../../shared/write.ts';
import { TARGETS } from '../copy.ts';
import { addEntry, WRITE_REFRESH } from '../queries.ts';

const MAX_ENTRY_UNITS = 100_000_000;
const MAX_NOTE = 500;

type EntryErrors = Partial<Record<'target' | 'date' | 'value' | 'note', string>>;

const clampDate = (target: Pick<WsTarget, 'periodFrom' | 'periodTo'>, today: string): string => (today < target.periodFrom ? target.periodFrom : today > target.periodTo ? target.periodTo : today);

export interface EntryForm {
  /** The targets an entry can go to: more than one, and the form asks which. */
  readonly targets: readonly WsTarget[];
  /** The one the entry goes to. */
  readonly target: WsTarget | undefined;
  /** The date, starting at today (or the nearest day of the period), always inside the period. */
  readonly date: string;
  /** The last date that can be chosen: the period's last day, or today. */
  readonly latest: string;
  readonly value: number | null;
  readonly note: string;
  readonly errors: EntryErrors;
  /** A refusal the server gave that no field names. */
  readonly message: string | null;
  readonly pick: (id: string) => void;
  readonly setDate: (date: string | null) => void;
  readonly setValue: (value: number | null) => void;
  readonly setNote: (note: string) => void;
  readonly submit: () => void;
  readonly reset: () => void;
  readonly isPending: boolean;
}

/** The entry form for one of `targets` (a card's or a row's own, or the page's current ones). A value is zero or more, in the target's unit. */
export function useEntryForm(targets: readonly WsTarget[], initialId: string | undefined, onSaved: () => void): EntryForm {
  const today = istToday();
  const [pickedId, setPickedId] = useState(initialId);
  const [picked, setPicked] = useState<string | null>(null);
  const [value, setValue] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<EntryErrors>({});
  const target = targets.find((candidate) => candidate.id === pickedId) ?? targets[0];

  const save = useWrite(addEntry, {
    invalidates: WRITE_REFRESH,
    onDone: (saved) => {
      toast.success(saved.replaced ? TARGETS.entry.replaced : TARGETS.entry.saved);
      setValue(null);
      setNote('');
      setPicked(null);
      onSaved();
    },
  });

  const date = picked ?? (target ? clampDate(target, today) : today);
  const latest = target && target.periodTo < today ? target.periodTo : today;
  const reset = (): void => {
    setPicked(null);
    setValue(null);
    setNote('');
    setErrors({});
    save.reset();
  };

  const submit = (): void => {
    const found: EntryErrors = {};
    if (target === undefined) found.target = TARGETS.entry.errors.target;
    else if (date < target.periodFrom || date > target.periodTo || date > today) found.date = TARGETS.entry.errors.date;
    if (value === null || value < 0 || value > MAX_ENTRY_UNITS) found.value = TARGETS.entry.errors.value;
    if (note.length > MAX_NOTE) found.note = TARGETS.entry.errors.note;
    setErrors(found);
    if (target === undefined || value === null || Object.keys(found).length > 0) return;
    save.mutate({ id: target.id, body: { entryOn: date, value: toThousandths(value), note: note.trim() } });
  };

  const refused = invalidFields(save.error).includes('entryOn') ? { date: TARGETS.entry.errors.date } : {};
  return {
    targets,
    target,
    date,
    latest,
    value,
    note,
    errors: { ...refused, ...errors },
    message: writeMessage(save.error),
    pick: (id) => {
      setPickedId(id);
      setPicked(null);
    },
    setDate: setPicked,
    setValue,
    setNote,
    submit,
    reset,
    isPending: save.isPending,
  };
}
