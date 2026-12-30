// People: the directory, people admin, departments and invitations (API-300 to API-329; paths under /api/v1/people).
//
// Two kinds of answer, kept apart on purpose:
// - the directory side, open to everyone signed in: a name, a designation, a department, a manager and direct reports,
//   for people who have not left;
// - the admin side, for people holding the hr_admin role only: a work email, the state (invited, active or
//   deactivated), the employment type, dates and the invitation.
// Every exported name starts with `WsPeople`; ws-org.ts already owns `WsPeopleQuery` and `WsPeopleList` (the picker),
// so this file uses `Directory`, `Roster` and the like after the prefix.
import { z } from 'zod';
import { EMPLOYMENT_TYPE } from '../enums.ts';
import { BusinessDate, Count, Id, Instant } from './http.ts';
import { DisplayName, OrgUnitName, PersonRef } from './refs.ts';
import { WS_INVITATION_SEND_STATE } from './ws-enums.ts';
import { WsPerson, type WsEndpoint } from './ws-org.ts';

// ---------------------------------------------------------------------------------------------------------------
// Shared limits and small shapes

/** The directory and the admin table show at most this many people a page. */
export const WS_PEOPLE_PAGE_MAX = 100;
export const WS_PEOPLE_PAGE_DEFAULT = 50;
/** Text limits the tables enforce (`person.display_name`, `person.designation`, `person.work_email`, `org_unit.name`). */
export const WS_PEOPLE_NAME_MAX = 120;
export const WS_PEOPLE_EMAIL_MAX = 120;
/** `person.employee_number`, the company code. */
export const WS_PEOPLE_CODE_MAX = 40;
export const WS_PEOPLE_DEPARTMENTS_MAX = 500;
export const WS_PEOPLE_REPORTS_MAX = 200;

/** Where a person is in their way in: never signed in, signed in, or left. */
export const WS_PEOPLE_STATE = ['invited', 'active', 'deactivated'] as const;
export const WsPeopleState = z.enum(WS_PEOPLE_STATE);
export type WsPeopleState = z.infer<typeof WsPeopleState>;

/** Employment types as the table holds them; `unknown` is a legacy value no form offers. */
export const WsPeopleEmploymentType = z.enum(EMPLOYMENT_TYPE);
export const WsPeopleEmploymentChoice = z.enum(EMPLOYMENT_TYPE).exclude(['unknown']);

const Email = z.string().trim().min(1).max(WS_PEOPLE_EMAIL_MAX);
const Name = z.string().trim().min(1).max(WS_PEOPLE_NAME_MAX);
const Designation = z.string().trim().max(WS_PEOPLE_NAME_MAX);
const OffsetText = z.string().regex(/^(0|[1-9]\d{0,5})$/).transform(Number);
const LimitText = z.string().regex(/^[1-9]\d{0,2}$/).transform(Number).pipe(z.int().max(WS_PEOPLE_PAGE_MAX));
const SearchText = z.string().trim().max(80);
const CompanyCode = z.string().trim().min(1).max(WS_PEOPLE_CODE_MAX);

/** One invitation as the admin table shows it. */
export const WsPeopleInvitation = z.strictObject({
  sendState: z.enum(WS_INVITATION_SEND_STATE),
  invitedAt: Instant,
  /** When a message last went out; null when none has (no sender configured, or the send failed). */
  lastSentAt: Instant.nullable(),
});
export type WsPeopleInvitation = z.infer<typeof WsPeopleInvitation>;

// ---------------------------------------------------------------------------------------------------------------
// The directory (everyone)

/**
 * API-300's query: `q` matches the start of any word of the name (never the work address, which only admins see);
 * `departmentId` narrows.
 */
export const WsPeopleDirectoryQuery = z.strictObject({
  q: SearchText.optional(),
  departmentId: Id.optional(),
  limit: LimitText.default(WS_PEOPLE_PAGE_DEFAULT),
  offset: OffsetText.default(0),
});
export type WsPeopleDirectoryQuery = z.input<typeof WsPeopleDirectoryQuery>;

/** A person in the directory: what every colleague may know. */
export const WsPeopleCard = z.strictObject({
  id: Id,
  displayName: DisplayName,
  designation: z.string().max(WS_PEOPLE_NAME_MAX).nullable(),
  department: z.strictObject({ id: Id, name: OrgUnitName }).nullable(),
  manager: PersonRef.nullable(),
});
export type WsPeopleCard = z.infer<typeof WsPeopleCard>;

/** API-300: people who have not left, by name. `total` counts every match, not only this page. */
export const WsPeopleDirectory = z.strictObject({
  items: z.array(WsPeopleCard).max(WS_PEOPLE_PAGE_MAX),
  total: Count,
});
export type WsPeopleDirectory = z.infer<typeof WsPeopleDirectory>;

/**
 * A department. `peopleCount` is people who have not left. `parent` and `head` are the admin's to see: everyone else
 * gets null for both, so the directory's filter can name departments without exposing how they are arranged.
 */
export const WsPeopleDepartment = z.strictObject({
  id: Id,
  name: OrgUnitName,
  /** The department above, or null for a top-level department (which sits under the company). */
  parent: z.strictObject({ id: Id, name: OrgUnitName }).nullable(),
  head: PersonRef.nullable(),
  peopleCount: Count,
});
export type WsPeopleDepartment = z.infer<typeof WsPeopleDepartment>;

/** API-301: every department that is not archived, by name. */
export const WsPeopleDepartments = z.strictObject({ items: z.array(WsPeopleDepartment).max(WS_PEOPLE_DEPARTMENTS_MAX) });
export type WsPeopleDepartments = z.infer<typeof WsPeopleDepartments>;

export const WsPeoplePersonParams = z.strictObject({ id: Id });

/** API-303: a person's page: who they are, who they report to and who reports to them. */
export const WsPeoplePerson = z.strictObject({
  person: WsPerson,
  manager: WsPerson.nullable(),
  directReports: z.array(WsPerson).max(WS_PEOPLE_REPORTS_MAX),
  /** Every direct report, even when the list above is cut. */
  reportCount: Count,
  /** `deactivated` only for an admin looking at someone who has left. */
  state: z.enum(['active', 'deactivated']),
});
export type WsPeoplePerson = z.infer<typeof WsPeoplePerson>;

// ---------------------------------------------------------------------------------------------------------------
// People admin (hr_admin only)

/**
 * API-302's query: the admin table's filters and page. `q` matches the start of any word of the name, or the start of the
 * work address, the PMS employee ID or the company code; `state` narrows to one state, absent shows everyone.
 */
export const WsPeopleRosterQuery = z.strictObject({
  q: SearchText.optional(),
  departmentId: Id.optional(),
  state: WsPeopleState.optional(),
  limit: LimitText.default(WS_PEOPLE_PAGE_DEFAULT),
  offset: OffsetText.default(0),
});
export type WsPeopleRosterQuery = z.input<typeof WsPeopleRosterQuery>;

/** One person as the admin table and the admin's details show them. */
export const WsPeopleAdminRow = z.strictObject({
  id: Id,
  displayName: DisplayName,
  /** The PMS's own employee ID (`PMS-90001`; the pilot's reserved block): given once by the database, never typed or changed. */
  pmsEmployeeId: z.string().max(20),
  /** The company's code for them (Keka's `employeeNumber`), when there is one. */
  companyCode: z.string().max(WS_PEOPLE_CODE_MAX).nullable(),
  workEmail: z.string().max(WS_PEOPLE_EMAIL_MAX),
  designation: z.string().max(WS_PEOPLE_NAME_MAX).nullable(),
  department: z.strictObject({ id: Id, name: OrgUnitName }).nullable(),
  manager: PersonRef.nullable(),
  employmentType: WsPeopleEmploymentType,
  joinedOn: BusinessDate.nullable(),
  exitedOn: BusinessDate.nullable(),
  state: WsPeopleState,
  /** Holds the hr_admin role today. */
  isAdmin: z.boolean(),
  /** Null for a person added some other way than this screen (the bootstrap admin). */
  invitation: WsPeopleInvitation.nullable(),
  /** False while the address is not on a company domain: they are here but cannot sign in yet. */
  canSignIn: z.boolean().optional(),
  /** They have signed in at least once, so their address can no longer be changed here. */
  signedInBefore: z.boolean().optional(),
  /** There is a Google sign-in an admin can reset. */
  signInResettable: z.boolean().optional(),
});
export type WsPeopleAdminRow = z.infer<typeof WsPeopleAdminRow>;

/** API-302: a page of the admin table, with each state's count under the same search and department. */
export const WsPeopleRoster = z.strictObject({
  items: z.array(WsPeopleAdminRow).max(WS_PEOPLE_PAGE_MAX),
  /** Matches of the filters as given, including `state`. */
  total: Count,
  counts: z.strictObject({ all: Count, invited: Count, active: Count, deactivated: Count }),
});
export type WsPeopleRoster = z.infer<typeof WsPeopleRoster>;

/** API-304: the admin's view of one person. */
export const WsPeopleAdminDetail = z.strictObject({
  person: WsPeopleAdminRow,
  /** People who have not left and whose manager they are today. */
  reportCount: Count,
});
export type WsPeopleAdminDetail = z.infer<typeof WsPeopleAdminDetail>;

/** API-305's body: add a person. A work address in an allowed domain is the one thing sign-in is matched on. */
export const WsPeopleAdd = z.strictObject({
  workEmail: Email,
  displayName: Name,
  designation: Designation.optional(),
  companyCode: CompanyCode.optional(),
  departmentId: Id.nullable().optional(),
  managerId: Id.nullable().optional(),
  employmentType: WsPeopleEmploymentChoice.default('employee'),
  /** Today unless given; a later date lets the person sign in only from that day. */
  joinedOn: BusinessDate.optional(),
  isAdmin: z.boolean().default(false),
});
export type WsPeopleAdd = z.input<typeof WsPeopleAdd>;

/** API-305's answer. */
export const WsPeopleAdded = z.strictObject({
  personId: Id,
  invitation: WsPeopleInvitation,
  /** Only when false: added with an address off the company domains, so nothing was sent and they cannot sign in yet. */
  canSignIn: z.boolean().optional(),
});
export type WsPeopleAdded = z.infer<typeof WsPeopleAdded>;

/**
 * API-306's body: the fields to change; a field left out stays. `managerId` or `managerEmail` (a person added in the
 * same file may be named by address) changes the manager; null removes it. Naming both is refused.
 */
export const WsPeopleUpdate = z
  .strictObject({
    /** The pilot only, and only before the person's first sign-in. */
    workEmail: Email.optional(),
    displayName: Name.optional(),
    designation: Designation.nullable().optional(),
    companyCode: CompanyCode.nullable().optional(),
    departmentId: Id.nullable().optional(),
    managerId: Id.nullable().optional(),
    managerEmail: Email.optional(),
    employmentType: WsPeopleEmploymentChoice.optional(),
    joinedOn: BusinessDate.optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), { message: 'Nothing to change.' })
  .refine((body) => body.managerId === undefined || body.managerEmail === undefined, { message: 'Name the manager once.', path: ['managerEmail'] });
export type WsPeopleUpdate = z.input<typeof WsPeopleUpdate>;

/** The answer of every write on a person: the person as the admin sees them now. */
export const WsPeopleWritten = z.strictObject({ person: WsPeopleAdminRow });
export type WsPeopleWritten = z.infer<typeof WsPeopleWritten>;

/** API-307's body: whether the person holds the hr_admin role afterwards. */
export const WsPeopleRole = z.strictObject({ admin: z.boolean() });
export type WsPeopleRole = z.infer<typeof WsPeopleRole>;

/** API-310's answer: where the invitation stands after a send. */
export const WsPeopleInvited = z.strictObject({ invitation: WsPeopleInvitation });
export type WsPeopleInvited = z.infer<typeof WsPeopleInvited>;

/**
 * API-313's answer: where a test email to the admin's own address stands. `not_configured` means no mail settings are
 * set; `failed` carries the mail server's reply code when there was one (a number from 100 to 599), and the step it came
 * at ('connect', 'auth', 'recipient' and so on), never the server's own words.
 */
export const WsPeopleTestEmail = z.strictObject({
  result: z.enum(['sent', 'not_configured', 'failed']),
  step: z.string().max(20).nullable(),
  code: z.int().min(100).max(599).nullable(),
});
export type WsPeopleTestEmail = z.infer<typeof WsPeopleTestEmail>;

/** API-314's body: work addresses to look for, as a file of people names its managers (at most one file's worth). */
export const WS_PEOPLE_LOOKUP_MAX = 500;
export const WsPeopleLookup = z.strictObject({ emails: z.array(Email).min(1).max(WS_PEOPLE_LOOKUP_MAX) });
export type WsPeopleLookup = z.input<typeof WsPeopleLookup>;

/** API-314's answer: which of those addresses belong to a person who can be a manager (not left, not suspended), in lower case. */
export const WsPeopleLookedUp = z.strictObject({ found: z.array(z.string().max(WS_PEOPLE_EMAIL_MAX)).max(WS_PEOPLE_LOOKUP_MAX) });
export type WsPeopleLookedUp = z.infer<typeof WsPeopleLookedUp>;

// ---------------------------------------------------------------------------------------------------------------
// Departments (hr_admin only)

/** API-311's body: a department. It sits under another department, or at the top when `parentId` is null or left out. */
export const WsPeopleDepartmentAdd = z.strictObject({
  name: OrgUnitName,
  parentId: Id.nullable().optional(),
  headPersonId: Id.nullable().optional(),
});
export type WsPeopleDepartmentAdd = z.input<typeof WsPeopleDepartmentAdd>;

/** API-312's body: the fields to change; null for `parentId` moves it to the top, null for `headPersonId` clears it. */
export const WsPeopleDepartmentUpdate = z
  .strictObject({
    name: OrgUnitName.optional(),
    parentId: Id.nullable().optional(),
    headPersonId: Id.nullable().optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), { message: 'Nothing to change.' });
export type WsPeopleDepartmentUpdate = z.input<typeof WsPeopleDepartmentUpdate>;

export const WsPeopleDepartmentWritten = z.strictObject({ department: WsPeopleDepartment });
export type WsPeopleDepartmentWritten = z.infer<typeof WsPeopleDepartmentWritten>;

// ---------------------------------------------------------------------------------------------------------------

export const WS_PEOPLE_ENDPOINTS = {
  'API-300': { id: 'API-300', method: 'GET', path: '/api/v1/people/directory', query: WsPeopleDirectoryQuery, response: WsPeopleDirectory },
  'API-301': { id: 'API-301', method: 'GET', path: '/api/v1/people/departments', response: WsPeopleDepartments },
  'API-302': { id: 'API-302', method: 'GET', path: '/api/v1/people/roster', query: WsPeopleRosterQuery, response: WsPeopleRoster },
  'API-303': { id: 'API-303', method: 'GET', path: '/api/v1/people/person/:id', params: WsPeoplePersonParams, response: WsPeoplePerson },
  'API-304': { id: 'API-304', method: 'GET', path: '/api/v1/people/person/:id/admin', params: WsPeoplePersonParams, response: WsPeopleAdminDetail },
  'API-305': { id: 'API-305', method: 'POST', path: '/api/v1/people/add', body: WsPeopleAdd, response: WsPeopleAdded },
  'API-306': { id: 'API-306', method: 'POST', path: '/api/v1/people/person/:id/update', params: WsPeoplePersonParams, body: WsPeopleUpdate, response: WsPeopleWritten },
  'API-307': { id: 'API-307', method: 'POST', path: '/api/v1/people/person/:id/role', params: WsPeoplePersonParams, body: WsPeopleRole, response: WsPeopleWritten },
  'API-308': { id: 'API-308', method: 'POST', path: '/api/v1/people/person/:id/deactivate', params: WsPeoplePersonParams, response: WsPeopleWritten },
  'API-309': { id: 'API-309', method: 'POST', path: '/api/v1/people/person/:id/reactivate', params: WsPeoplePersonParams, response: WsPeopleWritten },
  'API-310': { id: 'API-310', method: 'POST', path: '/api/v1/people/person/:id/invite', params: WsPeoplePersonParams, response: WsPeopleInvited },
  'API-311': { id: 'API-311', method: 'POST', path: '/api/v1/people/departments/add', body: WsPeopleDepartmentAdd, response: WsPeopleDepartmentWritten },
  'API-312': {
    id: 'API-312',
    method: 'POST',
    path: '/api/v1/people/departments/:id/update',
    params: WsPeoplePersonParams,
    body: WsPeopleDepartmentUpdate,
    response: WsPeopleDepartmentWritten,
  },
  'API-313': { id: 'API-313', method: 'POST', path: '/api/v1/people/test-email', response: WsPeopleTestEmail },
  'API-314': { id: 'API-314', method: 'POST', path: '/api/v1/people/lookup', body: WsPeopleLookup, response: WsPeopleLookedUp },
} as const satisfies Record<string, WsEndpoint>;
