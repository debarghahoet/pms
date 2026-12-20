// Every word the people area shows. Plain words, sentence case. Numbers and dates are formatted by the screens with
// the shared helpers (en-IN, IST), never written here.
import { formatCount } from '../../format.ts';
import { plural } from '../../shared/counts.ts';

/** What a refusal's `details.refusal` (the people module's reasons) says to the person. */
const REFUSALS = {
  email_invalid: 'That is not a work email address. Check it and try again.',
  email_domain_not_allowed: 'That address is not in a domain that can sign in here.',
  email_in_use: 'Someone already has that work email. Try another.',
  name_invalid: 'Enter a name of up to 120 characters.',
  designation_invalid: 'Enter a designation of up to 120 characters.',
  joining_date_invalid: 'Enter a real joining date.',
  department_not_found: 'That department no longer exists. Choose another.',
  manager_not_found: 'That manager is not an active person. Choose another.',
  role_invalid: 'That role could not be given.',
  manager_self: 'A person cannot be their own manager.',
  manager_below: 'That person reports to them, directly or further down. Choose someone else.',
  person_deactivated: 'This person has been deactivated.',
  person_active: 'This person is already active.',
  person_suspended: "This person is suspended. You can't lift that here.",
  deactivate_self: 'You cannot deactivate yourself.',
  last_admin: 'There must always be one admin who can sign in. Make someone else an admin first.',
  bootstrap_admin: 'This person is named as an admin in the deployment, so the role comes back at their next sign-in.',
  not_invited: 'This person has already signed in.',
  department_name_taken: 'Another department already has that name.',
  parent_not_found: 'That parent department no longer exists.',
  parent_cycle: 'A department cannot sit under itself or under one of its own.',
  head_not_found: 'That head is not an active person. Choose another.',
} as const;

export type Refusal = keyof typeof REFUSALS;

export const refusalText = (refusal: string): string | null => (refusal in REFUSALS ? REFUSALS[refusal as Refusal] : null);

/**
 * The invitation as a person reads it: the sentences the email says (modules/workspace/people/invitationEmail.ts), without
 * the line that names who invited, since whoever copies it is the one sending it.
 */
export const invitationMessage = (origin: string): string =>
  [
    "You're invited to the performance workspace",
    'Set your goals and see how they are going.',
    origin === '' ? 'Sign in at the address you were given.' : `Accept invitation: ${origin.replace(/\/+$/, '')}/sign-in?return=%2Fhome`,
    'Sign in with your work Google account.',
  ].join('\n\n');

/**
 * What a failed test email says, in plain words: the mail server's reply code and the step it came at. The server's own
 * words are never shown, since they can repeat an address.
 */
export function testEmailFailure(step: string | null, code: number | null): string {
  const reply = code === null ? '' : ` (reply ${code})`;
  // the mail API's steps carry an HTTP status, not a mail server's reply
  if (step === 'token' || step === 'send' || step === 'network') return "The email couldn't be sent. Check the mail settings.";
  // a 4xx is the server asking to try again, whatever the step (at sign-in it is usually a limit on tries)
  if (code !== null && code >= 400 && code < 500) return `The mail server could not take the message just now${reply}. Try again in a few minutes.`;
  if (code !== null && (code === 530 || code === 534 || code === 535 || (step === 'auth' && code >= 500))) return `The mail server refused the sign-in${reply}. Check the username and password.`;
  if (code !== null && code >= 500) return `The mail server rejected the message${reply}. Check the sender address and your own address.`;
  if (step === 'starttls') return "The mail server didn't offer a secure connection. Check the port.";
  if (step === 'auth') return "The mail server doesn't offer a sign-in method this app can use.";
  if (step === 'connect') return "The mail server couldn't be reached. Check the host and port.";
  if (step !== null) return "The mail server didn't answer in time. Try again in a few minutes.";
  return "The email couldn't be sent.";
}

/** Words joined by a middle dot, for a second line; the empty ones are left out. */
const dotted = (parts: readonly (string | null | undefined)[]): string => parts.filter((part) => part !== null && part !== undefined && part !== '').join(' · ');

const BULK_COLUMNS = ['Work email', 'Name', 'Designation', 'Department', "Manager's work email"] as const;

export const PEOPLE = {
  title: 'People',
  /** What each view is for (ui-standards 5.8): the line under the title, the same in the page and its skeleton. */
  purpose: {
    directory: 'Find anyone in the organisation and see who they work with.',
    admin: 'Keep the people list right: add people, change their details and manage who is active.',
    departments: 'The departments, who heads each one and how many people are in it.',
    tree: 'Manage each department tree, its pods, configurable positions, manual overrides and Keka sync log.',
  },
  failed: "People couldn't be loaded.",
  tryAgain: 'Try again',
  close: 'Close',
  cancel: 'Cancel',
  noValue: 'Not set',
  noDesignation: 'No designation yet',
  noDepartment: 'No department',
  noManager: 'No manager',
  /** A person's second line: designation and department, whichever they have. */
  role: (designation: string | null, department: string | null): string => dotted([designation, department]),
  count: (n: number): string => (n === 1 ? '1 person' : `${formatCount(n)} people`),

  tabs: { label: 'People views', directory: 'Directory', admin: 'People admin', departments: 'Departments', tree: 'Org tree' },

  viewOnly: "You're viewing as this person, so you can't change people here.",
  /** The page header's quiet menu, beside its one filled action. */
  moreActions: 'More actions',

  filters: {
    label: 'Directory filters',
    adminLabel: 'People admin filters',
    /** The directory matches names only; the admin table, which shows addresses, matches those too. */
    search: 'Search names',
    searchAdmin: 'Search name or email',
    department: 'Department',
    allDepartments: 'All',
    /** The department list's search field and its empty answer. */
    departmentSearch: { search: 'Find department', noMatches: 'No departments match' },
    state: 'State',
    allStates: 'All',
    clear: 'Clear filters',
  },

  /** The card each table sits in. */
  cards: {
    directory: 'All people',
    admin: 'People and invitations',
    departments: 'Departments',
    more: 'More for people and invitations',
    /** What each table is, in the card's info tooltip (a definition, never a subtitle). */
    info: {
      directory: 'Everyone who is still here, by name. Open a person to see who they report to and who reports to them.',
      admin: 'Everyone, with their state and whether their invitation email went out. Only admins see this table.',
      departments: 'The departments people belong to, where each sits, and who heads it. Only admins see this table.',
    },
  },

  directory: {
    caption: 'People in the directory',
    columns: { person: 'Person', designation: 'Designation', department: 'Department', manager: 'Manager' },
    /** One plain sentence: an empty card says what is missing and nothing else (the header already offers the action). */
    empty: 'Nobody has been added yet.',
    noMatch: 'No one matches these filters.',
  },

  pager: {
    label: 'Pages of people',
    shown: (from: number, to: number, total: number): string => `${formatCount(from)}–${formatCount(to)} of ${formatCount(total)}`,
    none: 'No people to show',
    previous: 'Previous page',
    next: 'Next page',
    first: 'This is the first page',
    last: 'This is the last page',
  },

  admin: {
    caption: 'People and their invitations',
    add: 'Add person',
    addMany: 'Add several people',
    columns: { person: 'Person', email: 'Work email', department: 'Department', manager: 'Manager', state: 'State', invitation: 'Invitation', actions: 'Actions' },
    empty: 'Nobody has been added yet.',
    noMatch: 'No one matches these filters.',
    tiles: {
      label: 'People figures',
      invited: { label: 'Invited', see: 'Show invited people', info: 'People who have been added but have not signed in yet.', none: 'Everyone invited has signed in' },
      active: { label: 'Active', see: 'Show active people', info: 'People who have signed in at least once.' },
      departments: {
        label: 'Departments',
        see: 'Show departments',
        info: 'The departments people belong to.',
        none: 'None set up yet',
        largest: (name: string, people: number): string => `Largest: ${name} (${people === 1 ? '1 person' : `${formatCount(people)} people`})`,
      },
      deactivated: { label: 'Deactivated', see: 'Show deactivated people', info: 'People who have left or been deactivated. They can no longer sign in.' },
      of: (n: number): string => `of ${formatCount(n)}`,
    },
    states: { all: 'All people', invited: 'Invited', active: 'Active', deactivated: 'Deactivated' },
    adminChip: 'Admin',
    /** The invitation email's send state, as a chip. */
    sendStates: { not_configured: 'Email not set up', sent: 'Sent', failed: 'Failed' },
    sentOn: (date: string): string => `Invitation sent ${date}`,
    invitation: { not_configured: "Not sent: email isn't set up", sent: 'Invitation sent', failed: 'Invitation not sent: it failed' },
    invitationNone: 'No invitation on record',
    /** The admin table's invitation column where there is no invitation to show. */
    noInvitation: { notInvited: '—', none: 'None yet' },
    testEmail: {
      action: 'Send a test email',
      sending: 'Sending…',
      sent: 'Test email sent to you',
      sentHelp: 'Check your inbox. It is the same message people get.',
      notConfigured: "Email isn't set up, so nothing was sent",
      notConfiguredHelp: 'Ask whoever manages the deployment to add the mail settings.',
      failed: "The test email wasn't sent",
    },
  },

  actions: {
    menuLabel: 'Actions',
    edit: 'Edit details',
    resend: 'Resend invitation',
    copy: 'Copy invitation',
    makeAdmin: 'Make admin',
    removeAdmin: 'Remove admin',
    deactivate: 'Deactivate',
    reactivate: 'Reactivate',
    more: 'More',
    openPage: 'Open full page',
    resent: (name: string): string => `Invitation sent again to ${name}`,
    resentNot: (name: string): string => `Invitation for ${name} was recorded, but no email was sent`,
    resentFailed: (name: string): string => `The invitation for ${name} could not be sent. Try again, or copy it.`,
    copied: 'Invitation copied',
    copyFailed: "The invitation couldn't be copied. Select it below and copy it by hand.",
    copyFallbackLabel: 'Invitation to copy',
    adminMade: (name: string): string => `${name} is now an admin`,
    adminRemoved: (name: string): string => `${name} is no longer an admin`,
    deactivated: (name: string): string => `${name} was deactivated`,
    reactivated: (name: string): string => `${name} was reactivated`,
    failed: "That couldn't be done.",
    deactivateSelf: 'You cannot deactivate yourself.',
    deactivateConfirm: {
      title: (name: string): string => `Deactivate ${name}?`,
      body: "They're signed out now and can't sign in until you reactivate them. Their direct reports shift up to their previous manager (or become unassigned if they head a department).",
      keep: 'Keep active',
      confirm: 'Deactivate',
      working: 'Deactivating…',
    },
    reactivateConfirm: {
      title: (name: string): string => `Reactivate ${name}?`,
      body: 'They can sign in again with their work Google account straight away.',
      keep: 'Cancel',
      confirm: 'Reactivate',
      working: 'Reactivating…',
    },
    removeAdminConfirm: {
      title: (name: string): string => `Remove ${name} as an admin?`,
      body: 'They keep their account and lose the admin pages at once. At least one admin must always remain.',
      keep: 'Keep as admin',
      confirm: 'Remove admin',
      working: 'Removing…',
    },
    makeAdminConfirm: {
      title: (name: string): string => `Make ${name} an admin?`,
      body: 'Admins can add and change people and departments, and view the app as someone else. Every admin action is recorded.',
      keep: 'Cancel',
      confirm: 'Make admin',
      working: 'Making admin…',
    },
  },

  form: {
    more: 'More options',
    addTitle: 'Add a person',
    addHelp: 'They can sign in with their work Google account as soon as you add them.',
    editTitle: (name: string): string => `Edit ${name}`,
    workEmail: 'Work email',
    workEmailHelp: "Their sign-in address. You can't change it later.",
    workEmailLine: (email: string): string => `Work email: ${email}`,
    name: 'Name',
    designation: 'Designation',
    department: 'Department',
    manager: 'Manager',
    employmentType: 'Employment type',
    joinedOn: 'Joining date',
    joinedOnHelp: "They can sign in from this day. If you leave it empty, it's today and they can sign in now.",
    admin: 'Make this person an admin',
    adminHelp: 'Admins add and change people and departments.',
    none: 'None',
    /** The department list's empty answer while searching. */
    departmentNoMatch: 'No departments match',
    types: { employee: 'Employee', intern: 'Intern', contract: 'Contract', unknown: 'Not recorded' },
    add: 'Add person',
    adding: 'Adding…',
    save: 'Save changes',
    saving: 'Saving…',
    loading: 'Loading…',
    errors: {
      email: 'Enter their work email.',
      name: 'Enter their name.',
      date: 'Enter the date as day, month and year.',
    },
    added: (name: string): string => `${name} was added`,
    addedSent: 'An invitation was sent by email.',
    addedNotSent: "Email isn't set up, so copy the invitation and send it yourself.",
    addedFailed: 'The invitation email could not be sent. Resend it, or copy the invitation.',
    saved: (name: string): string => `${name} was updated`,
    nothing: 'Nothing was changed.',
  },

  details: {
    purpose: 'Who this person is, who they report to and who reports to them.',
    title: 'Person',
    missing: 'This person could not be found. They may have left, or the link may be wrong.',
    failed: "This person couldn't be loaded.",
    department: 'Department',
    manager: 'Manager',
    reports: 'Direct reports',
    reportsNone: 'No direct reports',
    email: 'Work email',
    employment: 'Employment type',
    joined: 'Joined',
    left: 'Left',
    invitation: 'Invitation',
    state: 'State',
    role: 'Role',
    roles: { admin: 'Admin', member: 'Member' },
    reportsHeading: 'Direct reports',
    reportsMore: (more: number): string => `and ${more} more`,
    page: { back: { href: '/people', label: 'People' } },
    summary: 'Person summary',
    /** The pilot's section: this person's KPIs, for whoever may see them. */
    kpis: { heading: 'KPIs', none: 'No active KPIs.', open: 'Open their KPIs' },
  },

  departments: {
    caption: 'Departments',
    add: 'Add department',
    columns: { name: 'Department', parent: 'Sits under', head: 'Head', period: 'KPI period', people: 'People', actions: 'Actions' },
    /** The pilot's default KPI period of a department, set by an admin: new KPIs of its people start with it. */
    period: {
      of: { monthly: 'Monthly', quarterly: 'Quarterly', half_yearly: 'Half-yearly', yearly: 'Yearly' } as const,
      menuFor: (name: string): string => `default KPI period of ${name}`,
      viewOnly: 'View only',
      saved: (name: string): string => `Period saved for ${name}`,
    },
    topLevel: 'Top level',
    noHead: 'No head',
    editLabel: (name: string): string => `Edit ${name}`,
    editShort: 'Edit',
    empty: 'No departments yet.',
    dialog: {
      addTitle: 'Add a department',
      editTitle: (name: string): string => `Edit ${name}`,
      name: 'Name',
      parent: 'Sits under',
      parentHelp: 'Leave this at top level if the department is not part of another.',
      head: 'Head',
      headHelp: 'Optional. The person who leads the department.',
      add: 'Add department',
      adding: 'Adding…',
      save: 'Save changes',
      saving: 'Saving…',
      errors: { name: 'Enter a name.' },
      added: (name: string): string => `${name} was added`,
      saved: (name: string): string => `${name} was updated`,
    },
  },

  bulk: {
    title: 'Add several people',
    help: 'Upload a CSV file or paste one in. Each line is one person. Managers in the same file can come in any order.',
    columnsHeading: 'Columns, in this order',
    columnsLine: dotted(BULK_COLUMNS),
    table: { line: 'Line', person: 'Person', detail: 'Details', result: 'Result' },
    template: 'Download template',
    templateName: 'people-template.csv',
    upload: 'Upload a CSV file',
    pasteLabel: 'Or paste CSV text',
    pastePlaceholder: 'One person a line, with the columns above',
    fileTooBig: 'That file is too large. Split it into files of up to 500 people.',
    fileFailed: "That file couldn't be read.",
    check: 'Check the lines',
    checkNeed: 'Add some lines first.',
    start: (n: number): string => (n === 1 ? 'Add 1 person' : `Add ${formatCount(n)} people`),
    starting: 'Adding…',
    back: 'Change the file',
    done: 'Close',
    preview: {
      heading: 'Check before adding',
      summary: (ok: number, bad: number): string => `${PEOPLE_COUNT(ok)} ready${bad === 0 ? '' : `, ${bad} to fix`}`,
      caption: 'Lines of the file',
      line: (n: number): string => `Line ${n}`,
      detail: (email: string, department: string, managerEmail: string): string => dotted([email, department, managerEmail === '' ? '' : `reports to ${managerEmail}`]),
      ok: 'Ready',
      truncated: (max: number): string => `Only the first ${max} lines are used.`,
      fixHint: 'Fix the lines marked below in your file, then change the file. Lines that are ready can still be added.',
      checking: 'Checking…',
      managersHint: (n: number): string =>
        `${n === 1 ? '1 line names a manager' : `${formatCount(n)} lines name a manager`} who isn't in the file or the people list. Fix the file, or add ${n === 1 ? 'that person' : 'those people'} without a manager.`,
    },
    managerFindings: {
      unknown: "Manager isn't in the file or the people list",
      fileLine: (line: number): string => `Manager is on line ${line}, which needs fixing`,
      without: 'Will be added without a manager',
    },
    problems: {
      email: 'Not a work email address',
      emailTwice: 'This email is on an earlier line too',
      name: 'No name',
      nameLong: 'Name is longer than 120 characters',
      designationLong: 'Designation is longer than 120 characters',
      department: (name: string): string => `No department called ${name}`,
      manager: 'Manager is not a work email address',
      managerSelf: 'A person cannot be their own manager',
      columns: 'Too few columns',
    },
    running: {
      heading: 'Adding people',
      doneHeading: 'Finished',
      /** Each person added, and each manager set, is a step: five steps can be three people. */
      progress: (done: number, total: number): string => `${done} of ${plural(total, 'step', 'steps')}`,
      progressLabel: 'Progress',
      waiting: 'Pausing for a moment to stay within the request limit.',
    },
    result: {
      added: 'Added',
      exists: 'Already exists',
      failed: 'Not added',
      skipped: 'Not added: needs fixing',
      stopped: 'Not added: the service could not be reached',
      limited: 'Not added: too many requests, even after waiting',
      stoppedNote: "The run stopped because the service couldn't be reached. People already added stay added, so check the lines marked not added and run them again.",
      managerWorking: 'Setting the manager…',
      managerLeft: 'Added without a manager',
      managerSet: 'Manager set',
      managerMissing: 'Manager not found',
      managerFailed: 'Manager could not be set',
      waiting: 'Waiting',
      working: 'Adding…',
      summary: (added: number, exists: number, failed: number): string =>
        `${added} added${exists === 0 ? '' : `, ${exists} already existed`}${failed === 0 ? '' : `, ${failed} not added`}`,
    },
    finishedToast: (added: number): string => (added === 1 ? '1 person was added' : `${added} people were added`),
  },

  tree: {
    selectDepartment: 'Department',
    noDepartments: 'Add a department first to build its organisation tree.',
    companyRoot: (name: string): string => `Company tier: ${name}`,
    departmentHead: 'Department head',
    noHead: 'No head assigned',
    unassignedTitle: 'Unassigned members',
    unassignedNote: 'These members currently have no manager inside this department.',
    addPod: 'Add pod',
    addPosition: 'Add position',
    podsHeading: 'Pods',
    noPods: 'No pods yet. Add pods to group managers and members.',
    positionsHeading: 'Department positions',
    noPositions: 'No custom positions yet. Add reusable role labels for this department.',
    tierLabel: (tier: number): string => `Tier ${tier}`,
    slashPod: 'Remove pod',
    slashPodConfirm: {
      title: (name: string): string => `Remove ${name}?`,
      body: 'Child pods and members shift up to this pod’s parent unit immediately.',
      confirm: 'Remove pod',
      working: 'Removing…',
    },
    podDeleted: (movedUnits: number, movedMembers: number): string => `Pod removed (${movedUnits} sub-pods, ${movedMembers} members moved up)`,
    podCreated: (name: string): string => `${name} added`,
    positionCreated: (name: string): string => `Position ${name} added`,
    memberAssigned: 'Assignment saved as a manual override',
    overrideReset: (applied: boolean): string => (applied ? 'Override cleared and Keka value applied' : 'Manual override cleared'),
    memberSlashed: (count: number, unassigned: boolean): string =>
      unassigned ? `Removed from tree; ${count} report(s) are now unassigned` : `Removed from tree; ${count} report(s) shifted up`,
    kekaLinked: 'Keka',
    overrideBadge: (count: number): string => (count === 1 ? 'Manual override' : `${count} overrides`),
    overrideKekaSeen: (val: string): string => `Keka: ${val}`,
    resetOverride: 'Reset to Keka',
    assign: 'Assign',
    slash: 'Slash',
    reportsCount: (n: number): string => (n === 1 ? '1 report' : `${n} reports`),
    loading: 'Loading organisation tree…',
    failed: 'Could not load the organisation tree.',
    podDialog: {
      title: 'Add a pod',
      name: 'Pod name',
      submit: 'Add pod',
      saving: 'Adding…',
    },
    positionDialog: {
      title: 'Add a department position',
      name: 'Position name',
      tier: 'Hierarchy tier (1 = top)',
      description: 'Description',
      submit: 'Add position',
      saving: 'Adding…',
    },
    assignDialog: {
      title: (name: string): string => `Assign ${name}`,
      manager: 'Manager',
      pod: 'Pod',
      position: 'Position',
      designation: 'Designation',
      reason: 'Override reason (optional)',
      none: 'None / Unassigned',
      note: 'Changes saved here are flagged as manual overrides so Keka webhooks will not overwrite them.',
      submit: 'Save override',
      saving: 'Saving…',
    },
    slashDialog: {
      title: (name: string): string => `Slash ${name} from the tree?`,
      bodyDeptHead: (count: number): string => `They head this department. Removing them clears the head slot and marks ${count} direct report(s) as unassigned.`,
      bodyShiftUp: (count: number, parentName: string): string => `${count} direct report(s) will shift up to ${parentName}.`,
      bodyNoReports: 'They have no direct reports. They will be deactivated immediately.',
      previousParent: 'their previous manager',
      confirm: 'Slash node',
      working: 'Removing…',
    },
    kekaHeading: 'Keka webhook activity',
    kekaEmpty: 'No Keka webhook events received yet.',
    kekaStatuses: {
      applied: 'Applied',
      skipped_override: 'Skipped (override)',
      needs_review: 'Needs review',
      failed: 'Failed',
    },
  },
} as const;

function PEOPLE_COUNT(n: number): string {
  return n === 1 ? '1 line' : `${n} lines`;
}
