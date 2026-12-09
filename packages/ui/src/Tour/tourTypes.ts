/** What a tour is made of: its steps, its words, and how long it waits. Plain types and numbers; the card and the page logic are beside it. */
/** One stop of a tour: an element on the page, and a few plain words about it. */
export interface TourStep {
  /** Stable within the tour; the host keys on it. */
  id: string;
  /**
   * A CSS selector for the element to point at, or several in order of preference. For the first `preferMs` the first
   * selector alone is looked for (a page that is still arriving has not drawn its landmark yet); after that the first
   * that matches an element on screen wins, which is how a link in the navigation gives way to the "Menu" button that
   * holds it on a narrow screen, or a landmark that a page does not have gives way to one it does.
   */
  target: string | readonly string[];
  /** A short name for what this is. */
  title: string;
  /** One or two sentences. */
  body: string;
}

/** Finished: the person pressed Done. Dismissed: they skipped, pressed Escape, or no step could be shown. */
export type TourOutcome = 'finished' | 'dismissed';

export interface TourLabels {
  region: string;
  back: string;
  next: string;
  done: string;
  skip: string;
  step: (n: number, of: number) => string;
}

export const TOUR_LABELS: TourLabels = {
  region: 'Guided tour',
  back: 'Back',
  next: 'Next',
  done: 'Done',
  skip: 'Skip tour',
  step: (n, of) => `Step ${n} of ${of}`,
};

export interface TourProps {
  steps: readonly TourStep[];
  isOpen: boolean;
  /** The step to show, controlled. The tour calls `onIndexChange` for Back, Next, and for a step it has to skip. */
  index: number;
  onIndexChange: (index: number) => void;
  /** The tour has ended, by whichever way. The owner unmounts it or sets `isOpen` false. */
  onClose: (outcome: TourOutcome) => void;
  /** Words, for a language or a different wording. */
  labels?: Partial<TourLabels>;
  /** How long a step waits for its element before it is skipped, in ms. 2000 by default. */
  waitMs?: number;
  /** How long a step looks only for its first selector, in ms. 600 by default. */
  preferMs?: number;
}

/** Re-checks for a missing target this often, in ms. */
export const TOUR_POLL_MS = 100;
/** While a step shows, its target is measured again this often as well, for layouts that change without an event. */
export const TOUR_TRACK_MS = 250;
export const TOUR_WAIT_MS = 2000;
export const TOUR_PREFER_MS = 600;
