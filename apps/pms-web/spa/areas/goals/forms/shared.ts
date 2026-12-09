// What every form in the goal drawers shares: the id its submit button (in the drawer's footer) points at, and the hook that
// tells the drawer its form's write is running, so the footer button shows it.
import { useEffect } from 'react';

/** The id the drawer's submit button points at (`form` attribute). */
export const FORM_ID = 'goal-form';

/** What a form is given by the drawer that holds it. */
export interface FormProps {
  /** The write is done and the lists read again: leave the form. */
  readonly onDone: () => void;
  readonly onPending: (pending: boolean) => void;
}

export function usePending(pending: boolean, onPending: (pending: boolean) => void): void {
  useEffect(() => {
    onPending(pending);
    return () => onPending(false);
  }, [pending, onPending]);
}
