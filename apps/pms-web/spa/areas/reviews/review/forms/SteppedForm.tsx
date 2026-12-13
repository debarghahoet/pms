// A review form shown one part at a time, in a drawer: the kit's FormSteps (the step list, the current part, Previous and Next) inside a
// FormShell in its drawer layout, whose footer keeps the save status and hint and shows the send action only on the last part. Next is a move, never a send: it validates
// nothing and writes nothing but the draft the form already saves. Sending checks every part, and goes to the first part with something to
// fix, so the error summary's links land on a field that is in the page. The forms bring their parts, their checks and their send.
import { FormShell, FormSteps } from '@pms/ui';
import { type ReactNode, useState } from 'react';
import { formatTime } from '../../../../format.ts';
import { REVIEWS } from '../../copy.ts';
import type { FieldError } from './selfChecks.ts';

const T = REVIEWS.review.steps;

/** What the form's submit throws on a part that is not the last: it has moved on, which is not a send, so autosave carries on. */
const MOVED = new Error('moved to the next part');

export interface FormPart {
  id: string;
  /** Its name in the step list. */
  label: string;
  /** Complete: ticked in the list. */
  done: boolean;
  /** The ids of its fields, so an error takes the person to the part that holds it. */
  fields: readonly string[];
  /** Its fields, given what to say about each (the errors of the last send). */
  content: (errorOf: (fieldId: string) => string | undefined) => ReactNode;
}

export interface SteppedFormProps<D> {
  /** Names the drawer's scrolling body: the drawer's title. */
  title: string;
  /** Named: the list of parts ("Parts of this form"). */
  label: string;
  /** What the last send was refused for, said above the parts, where the person is looking. */
  notice?: ReactNode;
  parts: readonly FormPart[];
  draft: D;
  /** Saves the draft without a toast; resolves with the time it was saved. */
  save: (draft: D) => Promise<{ at: string }>;
  /** Every part's problems, in field order. */
  check: () => FieldError[];
  /** The write that sends; it says why it failed itself, and throws to stop. */
  send: () => Promise<void>;
  submitLabel: string;
  pendingLabel: string;
  hint: string;
}

export function SteppedForm<D>({ title, label, notice, parts, draft, save, check, send, submitLabel, pendingLabel, hint }: SteppedFormProps<D>): ReactNode {
  const [current, setCurrent] = useState(0);
  const [errors, setErrors] = useState<readonly FieldError[]>([]);
  const last = current >= parts.length - 1;
  const errorOf = (fieldId: string): string | undefined => errors.find((error) => error.fieldId === fieldId)?.message;
  return (
    <FormShell
      layout="drawer"
      label={title}
      variant="draft"
      draft={draft}
      onSave={async () => formatTime((await save(draft)).at)}
      errors={errors}
      hideSubmit={!last}
      validate={() => {
        if (!last) return [];
        const found = check();
        setErrors(found);
        const at = parts.findIndex((part) => found.some((error) => part.fields.includes(error.fieldId)));
        if (at >= 0 && at !== current) setCurrent(at);
        return found;
      }}
      onSubmit={async () => {
        if (!last) {
          setCurrent(current + 1);
          throw MOVED;
        }
        await send();
      }}
      submitLabel={submitLabel}
      pendingLabel={pendingLabel}
      hint={hint}
    >
      {notice}
      <FormSteps
        aria-label={label}
        steps={parts.map((part) => ({ id: part.id, label: part.label, done: part.done, content: part.content(errorOf) }))}
        current={current}
        onCurrentChange={setCurrent}
        labels={T}
      />
    </FormShell>
  );
}
