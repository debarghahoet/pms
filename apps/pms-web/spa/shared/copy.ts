// The words the shared page states use when a page gives none of its own.

export const PAGE_STATES = {
  /** A read that failed, with nothing to show in its place: what happened, then what to do (the button). */
  failed: "This page couldn't be loaded.",
  /** A read that failed where an earlier one is still on the page. */
  outOfDate: "This may be out of date: it couldn't be refreshed.",
  /** Reads the page again. Not "Try again": the notice bar's button, which may show too, only asks if the service answers. */
  reload: 'Load again',
  reloading: 'Loading…',
  /** A write the API refused without a sentence of its own. */
  notSaved: "That couldn't be saved. Check it and try again.",
} as const;

/** PersonPicker's words (shared/PersonPicker.tsx). A caller gives the label: who the person is for ("Owner"). */
export const PERSON_PICKER = {
  placeholder: 'Search by name',
  /** In the open list, while a search runs and there is nothing to show yet. */
  searching: 'Searching people…',
  /** In the open list, when the search found nobody. */
  none: 'No people match. Check the spelling, or search by first name.',
  /** In the open list, when the search couldn't be read. The shell's notice bar says why, when it knows. */
  failed: "People couldn't be loaded. Type again to search again.",
} as const;
