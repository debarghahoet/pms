import type { Meeting } from '../model.ts';

/** What every dialog of the meeting page is given: its meeting, whether it is open and how it closes. */
export interface DialogProps {
  meeting: Meeting;
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Closes the overlay after a write: Back, to the page the dialog was opened over. */
  onDone: () => void;
}
