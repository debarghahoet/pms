import { type SearchOverlay, useSearchOverlay } from '../../../shared/overlay.ts';
import type { PeopleSearch } from '../model.ts';

export interface PeopleOverlays {
  person: SearchOverlay;
  edit: SearchOverlay;
  add: SearchOverlay;
  dept: SearchOverlay;
  /** The add drawer is open, for one person or from a file. */
  addOpen: boolean;
  /** The person being edited, or undefined. */
  editId: string | undefined;
  detailsOpen: boolean;
  /** The department dialog's `new` or id, or undefined. */
  deptValue: string | undefined;
}

/**
 * The page's four overlays, each with a key of its own in the address (rule 18), and which one shows when more than one
 * is named: the add drawer first, then an edit, then a person's details, then the department dialog. Only an admin has
 * the add, edit and department overlays.
 */
export function usePeopleOverlays(search: PeopleSearch, admin: boolean): PeopleOverlays {
  const person = useSearchOverlay('person');
  const edit = useSearchOverlay('edit');
  const add = useSearchOverlay('add');
  const dept = useSearchOverlay('dept');
  const addOpen = admin && (search.add === 'one' || search.add === 'many');
  const editId = admin && !addOpen ? edit.value : undefined;
  const detailsOpen = !addOpen && editId === undefined && person.value !== undefined;
  // on the pilot's org tree `?dept=` is the department shown, not the dialog's key
  const deptValue = admin && !addOpen && editId === undefined && !detailsOpen && search.view !== 'tree' ? dept.value : undefined;
  return { person, edit, add, dept, addOpen, editId, detailsOpen, deptValue };
}
