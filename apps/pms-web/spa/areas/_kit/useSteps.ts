// A form shown one part at a time, for the pages that keep their own FormShell (autosave, the sticky footer, the leave guard): the
// step the form is on, and the three FormShell props that change with it. The primary action is left out of the footer until the last
// part; Next and Ctrl+Enter on an earlier part only move on; sending checks every part, and goes to the first one with something to
// fix, so the error summary's links land on a field that is in the page. Pair it with the kit's FormSteps.
import type { FormError, FormStep, FormStepsLabels } from '@pms/ui';
import { type ReactNode, useEffect, useRef, useState } from 'react';

/** The step list's words: English, as the review forms have them. */
export const STEP_LABELS: FormStepsLabels = {
  position: (current, total) => `Part ${current} of ${total}`,
  previous: 'Previous',
  next: 'Next',
  first: 'This is the first part',
  done: 'done',
};

/** What a part of the form says about itself. */
export interface StepPart {
  id: string;
  /** Its name in the step list. */
  label: string;
  /** Complete: ticked in the list. Left out: never ticked. */
  done?: boolean;
  /** Whether a field (by its DOM id) is in this part, so an error takes the person to the part that holds it. */
  owns: (fieldId: string) => boolean;
  content: ReactNode;
}

/** What a part that is not the last throws from the form's submit: it has moved on, which is not a send, so autosave carries on. */
const MOVED = new Error('moved to the next part');

export interface Steps {
  steps: readonly FormStep[];
  current: number;
  onCurrentChange: (index: number) => void;
  /** Spread into the FormShell. */
  shell: {
    hideSubmit: boolean;
    validate: () => readonly FormError[];
    onSubmit: (submitter: string | undefined) => Promise<unknown>;
  };
}

export function useSteps(parts: readonly StepPart[], check: () => readonly FormError[], send: (submitter: string | undefined) => Promise<unknown>): Steps {
  const [current, setCurrent] = useState(0);
  const index = Math.min(current, Math.max(0, parts.length - 1));
  const last = index >= parts.length - 1;
  // a send that goes back to a part with something to fix: the part takes focus as it opens, but the error summary the form has just
  // focused is where the person should land, so it takes focus again once the part is in
  const jumped = useRef(false);
  useEffect(() => {
    if (!jumped.current) return;
    jumped.current = false;
    document.querySelector<HTMLElement>('[data-component="error-summary"]')?.focus();
  }, [index]);
  return {
    steps: parts.map((part) => ({ id: part.id, label: part.label, ...(part.done === undefined ? {} : { done: part.done }), content: part.content })),
    current: index,
    onCurrentChange: setCurrent,
    shell: {
      hideSubmit: !last,
      validate: () => {
        if (!last) return [];
        const found = check();
        const at = parts.findIndex((part) => found.some((error) => part.owns(error.fieldId)));
        if (at >= 0 && at !== index) {
          jumped.current = true;
          setCurrent(at);
        }
        return found;
      },
      onSubmit: async (submitter) => {
        if (!last) {
          setCurrent(index + 1);
          throw MOVED;
        }
        await send(submitter);
      },
    },
  };
}
