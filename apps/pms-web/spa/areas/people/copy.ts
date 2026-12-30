// Every word the people area shows. Plain words, sentence case. Numbers and dates are formatted by the screens with
// the shared helpers (en-IN, IST), never written here.
import { PILOT_CHECKIN_LABELS } from '@pms/contracts/api';
import { formatCount } from '../../format.ts';
import { PRODUCT } from '../../routing/product.ts';
import { plural } from '../../shared/counts.ts';
import { KEKA_MISMATCH_WORDS } from './kekaMismatchWords.ts';

/** What a refusal's `details.refusal` (the people module's reasons) says to the person. */
const REFUSALS = {
  email_invalid: 'That is not a work email address. Check it and try again.',
  email_domain_not_allowed: 'That address is not in a domain that can sign in here.',
  email_locked: "They've signed in, so their address can't be changed here.",
  no_company_address: 'They have no company address, so nothing can be sent. Change their work email first.',
  email_in_use: 'Someone already has that work email. Try another.',
  company_code_invalid: 'Enter a company code of up to 40 characters.',
  company_code_in_use: 'Someone already has that company code. Try another.',
  company_code_reserved: 'That company code is kept for demo sign-in. Try another.',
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
  keka_not_configured: "Keka isn't connected to this site yet.",
  keka_forbidden: "Keka refused the request. Check the API key's access in Keka.",
  keka_department_not_top_level: 'Only top-level Keka departments can be in the pilot.',
  keka_department_unknown: 'Keka no longer lists one of those departments. Check Keka again.',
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

const BULK_COLUMNS = ['Work email', 'Name', 'Designation', 'Department', "Manager's work email", 'Company code (optional)'] as const;

export const PEOPLE = {
  title: 'People',
  /** What each view is for (ui-standards 5.8): the line under the title, the same in the page and its skeleton. */
  purpose: {
    directory: 'Find anyone in the organisation and see who they work with.',
    admin: 'Keep the people list right: add people, change their details and manage who is active.',
    departments: 'The departments, who heads each one and how many people are in it.',
    tree: 'Who reports to whom in each department, with its pods and positions.',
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
    searchAdmin: 'Search name, email or ID',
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
    /** The pilot's one notice for HR admins: Keka's mismatches, who cannot sign in yet and refused sign-ins, each with its count. */
    attention: {
      notice: (n: number, parts: readonly string[]): string => `${n === 1 ? '1 thing needs a look' : `${formatCount(n)} things need a look`}: ${parts.join(', ')}.`,
      mismatchCount: (n: number): string => (n === 1 ? '1 Keka mismatch' : `${formatCount(n)} Keka mismatches`),
      cannotCount: (n: number): string => `${formatCount(n)} can't sign in yet`,
      problemCount: (n: number): string => (n === 1 ? '1 sign-in problem' : `${formatCount(n)} sign-in problems`),
      open: 'See the list',
      title: 'Needs a look',
      help: 'Only HR admins see this.',
      mismatches: 'Keka mismatches',
      mismatchesHelp: 'Where Keka and this list disagree. Nobody is blocked by these. Fix them here or in Keka.',
      cannot: "Can't sign in yet",
      cannotHelp: 'They have no company address. Change their work email to a company one and they can sign in.',
      problems: 'Sign-in problems',
      problemsHelp: 'A sign-in we refused since they last got in.',
      when: 'Last tried',
      what: 'What happened',
      email: 'Work email',
      kekaCode: 'Company code in Keka',
      kekaEmail: 'Work email in Keka',
      here: 'Here as',
      notHere: 'Not linked to anyone here',
      more: (shown: number, total: number): string => `Showing the first ${formatCount(shown)} of ${formatCount(total)}.`,
    },
    noCompanyAddress: 'No company address',
    columns: { person: 'Person', employeeId: 'Employee ID', companyCode: 'Company code', email: 'Work email', department: 'Department', manager: 'Manager', state: 'State', invitation: 'Invitation', actions: 'Actions' },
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
    resetSignIn: 'Reset Google sign-in',
    signInReset: (name: string): string => `Google sign-in was reset for ${name}`,
    resetSignInConfirm: {
      title: (name: string): string => `Reset Google sign-in for ${name}?`,
      body: "They'll sign in again with their company Google account, and that account becomes theirs.",
      keep: 'Cancel',
      confirm: 'Reset sign-in',
      working: 'Resetting…',
    },
    failed: "That couldn't be done.",
    deactivateSelf: 'You cannot deactivate yourself.',
    deactivateConfirm: {
      title: (name: string): string => `Deactivate ${name}?`,
      body:
        PRODUCT === 'pilot'
          ? "They're signed out now and can't sign in until you reactivate them. Their KPIs and feedback stay. Reactivating them does not move their reports back."
          : "They're signed out now and can't sign in until you reactivate them. Their goals, feedback and reviews stay. People who report to them keep them as their manager until you change it.",
      keep: 'Keep active',
      confirm: 'Deactivate',
      working: 'Deactivating…',
    },
    reactivateConfirm: {
      title: (name: string): string => `Reactivate ${name}?`,
      body:
        PRODUCT === 'pilot'
          ? 'They can sign in again with their work Google account straight away. They come back with no manager and their old reports stay where they moved, so set their manager afterwards.'
          : 'They can sign in again with their work Google account straight away.',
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
    workEmailHelp:
      PRODUCT === 'pilot'
        ? 'Their sign-in address. Without a company address they are added but cannot sign in yet.'
        : "Their sign-in address. You can't change it later.",
    workEmailLine: (email: string): string => `Work email: ${email}`,
    workEmailBeforeSignIn: 'Their sign-in address, which must be a company one to sign in. You can change it until they first sign in.',
    workEmailFixed: (email: string): string => `Work email: ${email}. They've signed in, so their address can't be changed here.`,
    companyCode: 'Company code',
    companyCodeHelp: 'The code your HR system uses for them. Leave it empty if they have none.',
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
      companyCode: 'Use up to 40 characters.',
      date: 'Enter the date as day, month and year.',
    },
    added: (name: string): string => `${name} was added`,
    addedSent: 'An invitation was sent by email.',
    addedNotSent: "Email isn't set up, so copy the invitation and send it yourself.",
    addedFailed: 'The invitation email could not be sent. Resend it, or copy the invitation.',
    addedNoAddress: "No company address, so they can't sign in yet and nothing was sent.",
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
    employeeId: 'Employee ID',
    companyCode: 'Company code',
    kekaCheck: 'Keka check',
    signIn: 'Sign-in',
    cannotSignIn: "Can't sign in yet: no company address",
    signInProblem: 'Sign-in problem',
    problemOn: (what: string, date: string): string => `${what} Last tried ${date}.`,
    notSentNoAddress: 'Not sent: no company address',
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
    columns: { name: 'Department', parent: 'Sits under', head: 'Head', period: 'KPI period', checkin: 'Check-ins', people: 'People', actions: 'Actions' },
    /** The pilot's default KPI period of a department, set by an admin: new KPIs of its people start with it. */
    period: {
      of: { monthly: 'Monthly', quarterly: 'Quarterly', half_yearly: 'Half-yearly', yearly: 'Yearly' } as const,
      menuFor: (name: string): string => `default KPI period of ${name}`,
      viewOnly: 'View only',
      saved: (name: string): string => `Period saved for ${name}`,
    },
    /** The pilot's default check-in cadence of a department (P12), set by an admin beside the period: new KPIs of its people start with it. */
    checkin: {
      of: PILOT_CHECKIN_LABELS,
      menuFor: (name: string): string => `default check-ins of ${name}`,
      viewOnly: 'View only',
      saved: (name: string): string => `Check-ins saved for ${name}`,
    },
    /** The pilot's self feedback questions (decision P10): each department uses the company's set or its own, set by an admin. */
    sfq: {
      column: 'Self feedback',
      company: 'Company questions',
      own: (count: number): string => `Own · ${count} ${count === 1 ? 'question' : 'questions'}`,
      openFor: (name: string): string => `self feedback questions of ${name}`,
      companyButton: 'Edit company questions',
      title: (name: string): string => `Self feedback questions · ${name}`,
      companyTitle: 'Self feedback questions · Company',
      description: 'What people are asked when they give self feedback. Feedback already given keeps the questions it was asked.',
      choice: 'Questions for this department',
      choiceCompany: 'Company questions',
      choiceOwn: 'Own questions',
      choiceHelp: 'Own questions start as a copy of the company questions.',
      switching: 'Switching…',
      usesCompany: 'This department uses the company questions. Switch to own questions to change them here.',
      companyNote: 'Every department without questions of its own is asked these.',
      listLabel: 'Questions',
      loading: 'Loading the questions',
      failed: "The questions couldn't be loaded.",
      number: (n: number): string => `${n}.`,
      more: (n: number, text: string): string => `More for question ${n}: ${text}`,
      edit: 'Edit',
      moveUp: 'Move up',
      moveDown: 'Move down',
      remove: 'Delete',
      first: 'Already first',
      last: 'Already last',
      onlyOne: 'A set needs at least one question',
      viewOnly: 'View only',
      editLabel: 'Question',
      save: 'Save',
      saving: 'Saving…',
      cancel: 'Cancel',
      addLabel: 'Add a question',
      addHelp: (max: number): string => `Up to ${max} characters.`,
      add: 'Add question',
      adding: 'Adding…',
      full: (max: number): string => `A set holds at most ${String(max)} questions. Delete one to add another.`,
      empty: 'Enter a question.',
      long: (max: number): string => `Keep this to ${max} characters or fewer.`,
      close: 'Close',
      added: 'Question added',
      saved: 'Question saved',
      moved: 'Question moved',
      removed: 'Question deleted',
      nowOwn: (name: string): string => `${name} has its own questions`,
      nowCompany: (name: string): string => `${name} uses the company questions`,
      confirmTitle: (name: string): string => `Use the company questions for ${name}?`,
      confirmBody: 'The own questions of this department are deleted. Feedback already given keeps the questions it was asked.',
      confirmKeep: 'Keep own questions',
      confirmGo: 'Use company questions',
      confirming: 'Switching…',
      removeTitle: 'Delete this question?',
      removeBody: 'Feedback already given keeps it.',
      removeBodyCompany: 'It is no longer asked of any department that uses the company questions. Feedback already given keeps it.',
      removeKeep: 'Keep',
      removing: 'Deleting…',
      /** What the API's reasons say, for a refusal of a write on the questions (details.reason). */
      refusals: {
        too_many_questions: 'This set already has the most questions it can hold. Delete one to add another.',
        uses_company_questions: 'This department now uses the company questions. Switch to own questions to add one.',
        has_own_questions: 'This department already has its own questions.',
        last_question: 'A set needs at least one question.',
      } as Readonly<Record<string, string>>,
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
      codeLong: 'Company code is longer than 40 characters',
      codeTwice: 'This company code is on an earlier line too',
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

  /** The pilot's org tree (the pilot build only). */
  tree: {
    label: 'Reporting lines',
    treeLabel: 'Reporting lines in the department',
    treeInfo: 'The department head at the top, then its pods with their heads, then everyone else. A line you change here is kept, even when Keka says otherwise.',
    department: 'Department',
    searchDepartments: 'Search departments',
    noDepartmentMatch: 'No departments match',
    noDepartments: 'Add a department, or pick them from Keka below, then build its tree here.',
    addPod: 'Add pod',
    addPosition: 'Add position',
    vacantName: 'No department head',
    vacantLine: 'Set a head under Departments. Until then pods and people sit here.',
    headRole: 'Department head',
    unassignedName: 'Unassigned',
    unassignedLine: (n: number): string => (n === 1 ? '1 person with no manager in this department' : `${formatCount(n)} people with no manager in this department`),
    podLine: (head: string | null, people: number): string => [head === null ? 'No head yet' : `Head: ${head}`, people === 1 ? '1 person' : `${formatCount(people)} people`].join(' · '),
    reports: (n: number): string => (n === 1 ? '1 report' : `${formatCount(n)} reports`),
    byHand: (fields: readonly string[]): string => (fields.length === 1 ? `${fields[0]} set by hand` : `${fields.length} fields set by hand`),
    headMismatch: (n: number): string => (n === 1 ? '1 person reports elsewhere' : `${formatCount(n)} people report elsewhere`),
    /** A person in a pod who reports to someone other than the pod's head. */
    reportsTo: (manager: string | null): string => (manager === null ? 'Reports elsewhere' : `Reports to ${manager}`),
    headByHand: (fields: readonly string[]): string => (fields.length === 1 ? `Head's ${(fields[0] ?? '').toLowerCase()} set by hand` : `Head: ${fields.length} fields set by hand`),
    headNoManager: 'Head has no manager',
    fields: { manager: 'Manager', department: 'Department', pod: 'Pod', position: 'Position', designation: 'Designation' },
    /** One menu on every row, named for the row. */
    actions: 'Actions',
    actionsFor: (name: string): string => `Actions for ${name}`,
    changeLine: 'Change reporting line',
    headLine: (name: string): string => `Change ${name}'s reporting line`,
    deactivateHead: (name: string): string => `Deactivate ${name}`,
    useKeka: (field: string): string => `Use Keka's ${field.toLowerCase()}`,
    clearOverride: (field: string): string => `Let Keka set the ${field.toLowerCase()}`,
    /** The same, in a pod's menu, where the person is the pod's head. */
    headUseKeka: (name: string, field: string): string => `Use Keka's ${field.toLowerCase()} for ${name}`,
    headClearOverride: (name: string, field: string): string => `Let Keka set ${name}'s ${field.toLowerCase()}`,
    deactivate: 'Deactivate',
    editPod: 'Edit pod',
    removePod: 'Remove pod',
    failed: "The tree couldn't be loaded.",
    loading: 'Loading the tree',
    toasts: {
      overrideReset: (applied: boolean): string => (applied ? "Keka's value is back" : 'Back to Keka'),
      assigned: 'Changes saved',
      moved: (name: string, to: string): string => `${name} now reports to ${to}`,
      moveUndone: (name: string, to: string | null): string => (to === null ? `${name} is back where they were` : `${name} is back under ${to}`),
      // the Undo button leaves with its toast, so each failure names the row menu item that finishes the job
      undoFailed: (name: string): string => `Couldn't move ${name} back. Use Change reporting line on their row.`,
      stillByHand: (name: string, to: string | null): string =>
        `${to === null ? `${name} is back where they were` : `${name} is back under ${to}`}. To let Keka set their manager again, use their row's menu.`,
      podAdded: (name: string): string => `${name} added`,
      podSaved: (name: string): string => `${name} saved`,
      podRemoved: (name: string): string => `${name} removed`,
      positionAdded: (name: string): string => `${name} added`,
      positionSaved: (name: string): string => `${name} saved`,
      positionArchived: (name: string): string => `${name} archived`,
      positionRestored: (name: string): string => `${name} restored`,
      deactivated: (name: string, moved: number, unassigned: boolean): string =>
        moved === 0 ? `${name} deactivated` : unassigned ? `${name} deactivated and ${moved === 1 ? '1 report is' : `${formatCount(moved)} reports are`} now unassigned` : `${name} deactivated and ${moved === 1 ? '1 report' : `${formatCount(moved)} reports`} moved up`,
    },
    deactivateConfirm: {
      /** The title and the button do not change when the plan arrives; the lead says who moves. */
      title: (name: string): string => `Deactivate ${name}?`,
      /** Every case says it: the person is deactivated and signed out, and reactivating does not undo the move. */
      body: (name: string): string => `${name} is deactivated and signed out now. Their KPIs and feedback stay. Reactivating them does not move their reports back.`,
      movesUp: (reports: number, parent: string): string => `${reports === 1 ? 'Their 1 report moves' : `Their ${formatCount(reports)} reports move`} up to ${parent}:`,
      moves: (reports: number): string => (reports === 1 ? 'Their 1 report moves:' : `Their ${formatCount(reports)} reports move:`),
      becomeUnassigned: (reports: number, head: boolean): string =>
        `${head ? 'They head a department, so ' : 'No one above them can take them on, so '}${reports === 1 ? 'their 1 report has' : `their ${formatCount(reports)} reports have`} no manager afterwards:`,
      /** When the plan could not be read: the rule, not a list. */
      planFailed: "We couldn't check who reports to them. Their reports move up to the first active person above them, or have no manager if they head a department.",
      keep: 'Keep active',
      confirm: 'Deactivate',
      working: 'Deactivating…',
      /** The button's name while the plan loads. */
      checking: 'Checking who reports to them…',
    },
    /** The question after a person is dragged onto another. */
    moveConfirm: {
      title: (name: string, to: string): string => `Move ${name} under ${to}?`,
      body: (to: string): string => `${to} assigns and rates their KPIs from now on.`,
      carried: (n: number): string => (n === 1 ? 'The 1 person below them in this department moves with them.' : `The ${formatCount(n)} people below them in this department move with them.`),
      staysInPod: (pod: string): string => `They stay in ${pod}.`,
      keka: 'This stays, even when Keka sends a different manager.',
      keep: 'Keep as is',
      confirm: 'Move',
      working: 'Moving…',
      undo: 'Undo',
      /** The Undo button's accessible name: it starts with the word shown and says what it undoes. */
      undoName: (name: string, to: string): string => `Undo moving ${name} under ${to}`,
    },
    removePodConfirm: {
      title: (name: string): string => `Remove ${name}?`,
      body: (parent: string): string => `The pod goes away. Its people and the pods under it move up to ${parent}.`,
      keep: 'Keep pod',
      confirm: 'Remove pod',
      working: 'Removing…',
    },
    podsMove: (n: number): string => (n === 1 ? '1 pod under it moves up too' : `${formatCount(n)} pods under it move up too`),
    /** One line of a move preview: who, and where they go. */
    move: (name: string, to: string | null): string => `${name} → ${to ?? 'Unassigned'}`,
    moreMoves: (n: number): string => `and ${formatCount(n)} more`,
    moveListLabel: 'Who moves where',
    podDrawer: {
      addTitle: 'Add a pod',
      editTitle: 'Edit pod',
      help: 'A pod is a manager and the people who report to them.',
      name: 'Pod name',
      head: 'Pod head',
      headHelp: 'Everyone in the pod will report to the head.',
      parent: 'Sits under',
      topLevel: (department: string): string => `${department} (top level)`,
      noMatch: 'No pods match',
      add: 'Add pod',
      adding: 'Adding…',
      save: 'Save changes',
      saving: 'Saving…',
      errors: { name: 'Enter a name for the pod.', nameLong: (max: number): string => `Use ${max} characters or fewer.`, nothing: 'Change something first.', parent: "A pod can't sit there. Choose another.", head: "That person can't be the head. Choose someone else." },
    },
    assignDrawer: {
      title: (name: string): string => `Reporting line for ${name}`,
      help: 'What you change here stays, even when Keka sends something different.',
      manager: 'Manager',
      pod: 'Pod',
      position: 'Position',
      designation: 'Designation',
      reason: 'Reason',
      reasonHelp: 'Optional. Shown to other admins.',
      none: 'None',
      noMatch: 'No match',
      save: 'Save changes',
      saving: 'Saving…',
      /** Who set a field by hand, when, and why: what the reason's help promises other admins. */
      heldNote: (field: string, by: string, at: string, reason: string | null): string => `${field} set by ${by} on ${at}${reason === null ? '.' : `: ${reason}`}`,
      errors: {
        long: (max: number): string => `Use ${max} characters or fewer.`,
        nothing: 'Change something first.',
        manager: "That person can't be their manager. Choose someone who doesn't report to them.",
        pod: "That pod isn't available for this person.",
        position: "That position isn't available for this person's department.",
      },
    },
    positionDrawer: {
      addTitle: 'Add a position',
      editTitle: 'Edit position',
      help: 'The names this department uses for its roles. Other departments have their own.',
      name: 'Position name',
      level: 'Level',
      levelHelp: 'A number from 1 to 20. 1 is the most senior.',
      description: 'What it covers',
      add: 'Add position',
      adding: 'Adding…',
      save: 'Save changes',
      saving: 'Saving…',
      errors: { nameTaken: 'Another position in this department has that name.', name: 'Enter a name for the position.', long: (max: number): string => `Use ${max} characters or fewer.`, level: 'Enter a level from 1 to 20.', nothing: 'Change something first.' },
    },
    positions: {
      heading: 'Positions',
      info: "The role names this department uses. Each person's position shows on their row.",
      caption: 'Positions in this department',
      columns: { name: 'Position', level: 'Level', people: 'People', actions: 'Actions' },
      empty: 'No positions yet.',
      archived: 'Archived',
      actionsFor: (name: string): string => `Actions for ${name}`,
      edit: 'Edit position',
      archive: 'Archive position',
      restore: 'Restore position',
      archiveConfirm: {
        title: (name: string): string => `Archive ${name}?`,
        body: (people: number): string =>
          people === 0
            ? 'Nobody holds it. It leaves the list, and you can restore it from here.'
            : `${people === 1 ? '1 person holds' : `${formatCount(people)} people hold`} it. They keep it, but it stops showing on their rows until you restore it.`,
        keep: 'Keep position',
        confirm: 'Archive position',
        working: 'Archiving…',
      },
    },
    keka: {
      heading: 'Keka updates',
      info: 'The latest changes Keka sent about people. Anything you set by hand is kept.',
      caption: 'Recent Keka updates',
      columns: { event: 'Update', result: 'Result', when: 'When' },
      empty: 'No Keka updates yet.',
      failed: "Keka updates couldn't be loaded.",
      /** What an update was about, by what Keka's event means (the server's own reading of it). */
      kinds: { added: 'Person added', updated: 'Person changed', exited: 'Person left' } as Readonly<Record<string, string>>,
      /** An update the site does not act on: its Keka type, said as it is. */
      ignored: (type: string): string => `Ignored: ${type === '' ? 'unknown update' : type}`,
      other: 'Other update',
      /** The sentence for a row, by what happened and what Keka's update was about; never the server's own summary. */
      applied: { added: 'Added from Keka.', updated: 'Updated from Keka.', exited: 'Marked as left, as Keka says.' } as Readonly<Record<string, string>>,
      appliedOther: 'Applied.',
      skipped: 'Keka sent a change, but this site keeps what you set by hand.',
      notApplied: "This update couldn't be applied.",
      review: 'Check their reporting line.',
      /** What needs a look, in plain words, by the server's flag. */
      flags: {
        department_unmatched: "Keka's department isn't in this site.",
        department_unreadable: "Keka's department couldn't be read.",
        department_move_blocked: 'The department move was held back.',
        manager_unmatched: "Keka's manager isn't in this site.",
        manager_cycle: "Keka's manager would make a loop.",
        ...KEKA_MISMATCH_WORDS,
      } as Readonly<Record<string, string>>,
      statuses: { applied: 'Applied', skipped_override: 'Kept your change', needs_review: 'Needs review', failed: 'Failed' },
    },
    /** Choosing the pilot's departments from Keka and bringing their people in. */
    kekaImport: {
      departments: {
        heading: 'Departments in the pilot',
        info: 'Keka\'s top-level departments. The pilot takes its people from the ones you tick.',
        group: 'Keka departments',
        choice: (name: string, working: number): string => `${name} · ${formatCount(working)} working`,
        idle: 'Check Keka to see its departments.',
        none: 'Keka lists no departments.',
        save: 'Save departments',
        saving: 'Saving…',
        saved: 'Departments saved',
        unchanged: 'No changes to save.',
        tooMany: 'Pick up to 20 departments.',
      },
      heading: 'Keka import',
      info: 'Full-time, permanent people who have been with us for three months, plus everyone above them who is outside the teams. Importing sends no email.',
      idle: 'Check Keka to see who would be added. Nothing changes until you import.',
      viewOnly: "Keka isn't read while you view as someone.",
      check: 'Check Keka',
      checkAgain: 'Check again',
      checking: 'Reading Keka…',
      failed: "Keka couldn't be read. Try again in a minute.",
      stale: "Keka couldn't be read again, so this is the last check. Try again in a minute.",
      partial: 'Keka has more records than one check reads, so these counts are partial.',
      noScope: 'No department is in the pilot yet. Tick the departments and save.',
      caption: 'Pilot departments in Keka',
      columns: { department: 'Department', working: 'Working in Keka', members: 'In the pilot', intern: 'Interns out', partTime: 'Part time out', under3Months: 'Under 3 months out' },
      outside: (n: number): string => `Managers above the teams: ${formatCount(n)}`,
      probation: (n: number): string => `Keka's probation flag disagrees with the three-month rule for ${n === 1 ? '1 person' : `${formatCount(n)} people`}.`,
      peopleCaption: 'People to add, update or check',
      lookCaption: 'People who need a look',
      peopleColumns: { name: 'Name', change: 'Change', note: 'Note' },
      noChanges: 'Everyone here already matches Keka.',
      noName: 'No name in Keka',
      actions: { create: 'Add', link: 'Link to Keka', update: 'Update', unchanged: 'No change', review: 'Needs a look', skip: 'Left out' },
      changes: { department: 'department', manager: 'manager', companyCode: 'company code' },
      flags: {
        department_unmatched: "Keka's department isn't in this site.",
        department_unreadable: "Keka's department couldn't be read.",
        department_move_blocked: 'The department move was held back.',
        manager_unmatched: "Keka's manager isn't in this site.",
        manager_cycle: "Keka's manager would make a loop.",
        override_department: 'Their department was set by hand, so it is kept.',
        override_manager: 'Their manager was set by hand, so it is kept.',
        ...KEKA_MISMATCH_WORDS,
        rehire: 'They left here before. Check before adding them back.',
        missing_email_or_name: 'Keka has no work email or name for them.',
        unreadable: "Keka's record couldn't be read.",
        not_working_in_keka: 'Keka no longer lists them as working.',
        left_pilot_scope: "They're no longer in the pilot's teams in Keka.",
        // the import's own: a write that didn't go through, and why a new person couldn't be added (provisionPerson's refusals)
        failed: "This one didn't go through. Import again to retry.",
        email_invalid: "Keka's work email for them isn't a valid address.",
        email_in_use: 'Someone here already has their work email.',
        company_code_in_use: 'Someone here already has their company code.',
        company_code_reserved: "Their company code in Keka is kept for demo sign-in here.",
        name_invalid: "Keka's name for them can't be used here.",
        designation_invalid: "Keka's designation for them can't be used here.",
        joining_date_invalid: "Keka's joining date for them can't be read.",
        department_not_found: 'Their department here no longer exists.',
        manager_not_found: 'Their manager here is no longer active.',
      } as Readonly<Record<string, string>>,
      otherFlag: 'Check them in Keka.',
      notFinished: "This one didn't go through. Check them in Keka.",
      checkFirst: 'Check Keka before importing.',
      checkAgainFirst: 'Check again before importing.',
      wait: 'Waiting for Keka.',
      savedSince: 'The departments changed since this check. Check again to see who would be added.',
      import: (n: number): string => (n === 0 ? 'Import people' : `Import ${n === 1 ? '1 person' : `${formatCount(n)} people`}`),
      importing: 'Importing…',
      nothing: 'Nothing to add or update.',
      importFailed: "The import didn't finish. Wait a minute, then check Keka again to see what is left.",
      result: {
        added: (n: number): string => `added ${formatCount(n)}`,
        linked: (n: number): string => `linked ${formatCount(n)}`,
        updated: (n: number): string => `updated ${formatCount(n)}`,
        review: (n: number): string => `${formatCount(n)} ${n === 1 ? 'needs' : 'need'} a look`,
        failed: (n: number): string => `${formatCount(n)} failed`,
        nothing: 'Nothing changed: everyone already matches Keka.',
        more: 'Only the first of those who need a look are listed.',
      },
    },
  },
} as const;

function PEOPLE_COUNT(n: number): string {
  return n === 1 ? '1 line' : `${n} lines`;
}
