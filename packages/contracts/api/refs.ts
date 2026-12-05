// The names a view shows beside an id: a person, an org unit or a programme, as metadata (06 §7.1).
import { z } from 'zod';
import { Id } from './http.ts';

/** `person.display_name`: 1 to 120 characters (08 §3). */
export const DisplayName = z.string().min(1).max(120);
/** `org_unit.name`: 1 to 120 characters (08 §3.4). */
export const OrgUnitName = z.string().trim().min(1).max(120);
/** A programme's `title` in its definition (08 §4). */
export const ProgrammeTitle = z.string().min(1).max(80);

/** A person, as lists and pickers name them. */
export const PersonRef = z.strictObject({ id: Id, displayName: DisplayName });
export type PersonRef = z.infer<typeof PersonRef>;
/** A department or a pod. */
export const OrgUnitRef = z.strictObject({ id: Id, name: OrgUnitName });
export type OrgUnitRef = z.infer<typeof OrgUnitRef>;
/** A programme. */
export const ProgrammeRef = z.strictObject({ id: Id, title: ProgrammeTitle });
export type ProgrammeRef = z.infer<typeof ProgrammeRef>;
