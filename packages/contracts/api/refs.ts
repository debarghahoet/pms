// The names a list shows beside an id: a person or an org unit, as metadata (06 §7.1).
import { z } from 'zod';
import { Id } from './http.ts';
import { DisplayName } from './session.ts';

/** A person, as lists and pickers name them: `person.display_name`. */
export const PersonRef = z.strictObject({ id: Id, displayName: DisplayName });
export type PersonRef = z.infer<typeof PersonRef>;

/** `org_unit.name`: 1 to 120 characters (08 §3.4). */
export const OrgUnitName = z.string().trim().min(1).max(120);
/** A department or a pod, as lists name them. */
export const OrgUnitRef = z.strictObject({ id: Id, name: OrgUnitName });
export type OrgUnitRef = z.infer<typeof OrgUnitRef>;
