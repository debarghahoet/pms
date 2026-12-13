// The workspace's demo data (the 1:1s, feedback and invitation screens): people who were invited and have not signed in yet, with
// the invitation email as it went; 1:1 meetings between a manager and their people, with talking points, action items and notes;
// and 360 feedback requests in each state, with their questions and answers. Synthetic: role labels only. The free text is sealed,
// so it is in the content tier; what holds none is plain. Deterministic, and idempotent like every row of the seed.
import { seedId } from './ids.ts';
import type { Org } from './org.ts';
import { SEED_INVITED } from './roster.ts';
import { writePerformance } from './workspace-performance.ts';
import { writeCompanyGoals, writeShowcase } from './workspace-showcase.ts';
import { type DayNumber, isoDate, isoWeekday, ist } from './time.ts';
import { sealedRow, type SeedWriter } from './writer.ts';

/** The one invitation whose email failed to send; the rest went out. */
const FAILED_INVITE = 'marketing.intern.01';

const FEEDBACK_QUESTIONS = [
  { id: 'delivers', kind: 'rating', text: 'Delivers what they commit to, on time and to a good standard.', required: true },
  { id: 'collaborates', kind: 'rating', text: 'Works well with others and makes the people around them more effective.', required: true },
  { id: 'communicates', kind: 'rating', text: 'Communicates clearly, listens, and keeps people informed.', required: true },
  { id: 'owns', kind: 'rating', text: 'Takes ownership, including when things go wrong.', required: true },
  { id: 'keep_doing', kind: 'text', text: 'What should this person keep doing? Give one or two examples.', required: true },
  { id: 'do_differently', kind: 'text', text: 'What is one thing they could do differently to be more effective?', required: false },
] as const;
const KEEP = [
  'Explains the reasoning behind a change, so reviews go faster.',
  'Picks up the hard incidents calmly and writes them up well.',
  'Shares what they learn at the end of each sprint.',
  'Helps newer colleagues without being asked.',
];
const DIFFERENTLY = ['Raise delivery risks a little earlier.', 'Say no more often when the plate is full.', 'Write the design note before starting the work.'];

const TALKING_POINTS = [
  'Goals for the quarter and where we are',
  'The hiring plan for the next two months',
  'Review of last week’s incident',
  'Learning budget and the course you wanted to take',
  'Handover plan before the holidays',
  'How the new joiner is settling in',
  'Workload and what can wait',
  'Feedback from the last release',
];
const ACTION_ITEMS = [
  'Share the revised plan with the team',
  'Book time for the incident review',
  'Send the learning budget request',
  'Write up the handover notes',
  'Reply to the open design question',
  'Draft the goals for next quarter',
];
const SHARED_NOTES = [
  'We agreed to start with the plan, then the incident review.\nBring the numbers next time.',
  'Good progress on the main goal. The open risk is the release date.',
  'Agreed to keep the weekly slot and move the review to Thursday.',
];
const PRIVATE_NOTES = ['Ask about the team rota. Check how the newest joiner is settling in.', 'Raise the promotion conversation after the next review cycle.', 'Follow up on the workload point.'];

/** [organizer, participant, how often]: a manager and each of their people, and a few managers and their manager. */
const PAIRS: readonly (readonly [string, string, 'weekly' | 'fortnightly' | 'monthly'])[] = [
  // Tech Manager A holds a 1:1 with each of the eight people who report to him
  ['tech.manager.a', 'tech.engineer.07', 'fortnightly'],
  ['tech.manager.a', 'tech.engineer.01', 'fortnightly'],
  ['tech.manager.a', 'tech.engineer.02', 'fortnightly'],
  ['tech.manager.a', 'tech.engineer.03', 'fortnightly'],
  ['tech.manager.a', 'tech.engineer.04', 'fortnightly'],
  ['tech.manager.a', 'tech.engineer.05', 'fortnightly'],
  ['tech.manager.a', 'tech.engineer.06', 'fortnightly'],
  ['tech.manager.a', 'tech.sysadmin', 'fortnightly'],
  ['tech.manager.b', 'tech.engineer.08', 'weekly'],
  ['tech.manager.c', 'tech.engineer.13', 'fortnightly'],
  ['tech.head', 'tech.manager.a', 'monthly'],
  ['product.manager.a', 'product.member.01', 'fortnightly'],
  ['product.head', 'product.manager.a', 'monthly'],
  ['pod.manager.a', 'pod.a.member.01', 'weekly'],
  ['marketing.content.lead', 'marketing.content.01', 'fortnightly'],
  ['marketing.head', 'marketing.content.lead', 'monthly'],
  ['people.hr.admin.a', 'tech.manager.a', 'monthly'],
  ['people.hr.sponsor', 'people.hr.admin.a', 'weekly'],
  // the leadership member meets each head
  ['leadership.member.a', 'tech.head', 'monthly'],
  ['leadership.member.a', 'product.head', 'monthly'],
  ['leadership.member.a', 'marketing.head', 'monthly'],
  ['leadership.member.a', 'people.hr.sponsor', 'monthly'],
];
export function writeWorkspace(w: SeedWriter, org: Org): void {
  const A: DayNumber = org.asOf;
  const at = (day: DayNumber, hh: number, mm = 0) => ist(day, hh, mm);
  writeInvitations(w, org, A, at);
  writeMeetings(w, org, A, at);
  writeFeedback(w, org, A, at);
  writeCompanyGoals(w, org);
  writePerformance(w, org);
  writeShowcase(w, org);
}

function writeInvitations(w: SeedWriter, org: Org, A: DayNumber, at: (d: DayNumber, h: number, m?: number) => string): void {
  const by = org.id('people.hr.admin.a');
  for (const [i, key] of SEED_INVITED.entries()) {
    const person = org.get(key);
    const invited = at(A - 6 + (i % 3), 11, 10 + i);
    const failed = key === FAILED_INVITE;
    w.insert('ws_invitation', {
      id: seedId('ws_invitation', key),
      person_id: person.id,
      email: `${key}@synthetic.example`,
      invited_by_person_id: by,
      invited_at: invited,
      last_sent_at: failed ? null : invited,
      send_state: failed ? 'failed' : 'sent',
      accepted_at: null,
    });
  }
}

/** The pair whose middle meeting was cancelled, and the one with a meeting nobody marked held (it is in the past, so it is listed there). */
const CANCELLED_PAIR = 'tech.head|tech.manager.a';
const MISSED_PAIR = 'tech.manager.c|tech.engineer.13';

/** The weekday on or before `day`: a 1:1 is never on a Saturday or a Sunday. Moving a meeting by whole weeks keeps it on a weekday. */
const weekdayOnOrBefore = (day: DayNumber): DayNumber => (isoWeekday(day) > 5 ? day - (isoWeekday(day) - 5) : day);
/** The weekday on or after `day`. */
const weekdayOnOrAfter = (day: DayNumber): DayNumber => (isoWeekday(day) > 5 ? day + (8 - isoWeekday(day)) : day);

const hashOf = (text: string): number => Number.parseInt(seedId('one-on-one', text).slice(0, 8), 16);

/**
 * Everyone with an active manager meets them, so most people of a department have had a 1:1 in the last month and a few have not: the listed pairs
 * above (written in full) and a lighter pair for each other person (a held meeting and the next, monthly), about one in eight left out.
 */
function allPairs(org: Org): { organizer: string; participant: string; cadence: 'weekly' | 'fortnightly' | 'monthly'; light: boolean }[] {
  const listed = PAIRS.map(([organizer, participant, cadence]) => ({ organizer, participant, cadence, light: false }));
  const met = new Set(PAIRS.map(([, participant]) => participant));
  const more = org.people.flatMap((person) => {
    const manager = person.spec.manager === undefined ? undefined : org.managerOn(person.spec.key, org.asOf);
    if (person.status !== 'active' || manager === undefined || met.has(person.spec.key) || org.get(manager).status !== 'active') return [];
    if (hashOf(person.spec.key) % 8 === 0) return [];
    return [{ organizer: manager, participant: person.spec.key, cadence: 'monthly' as const, light: true }];
  });
  return [...listed, ...more];
}

function writeMeetings(w: SeedWriter, org: Org, A: DayNumber, at: (d: DayNumber, h: number, m?: number) => string): void {
  for (const [p, { organizer, participant, cadence, light }] of allPairs(org).entries()) {
    const step = cadence === 'weekly' ? 7 : cadence === 'fortnightly' ? 14 : 28;
    const series = seedId('ws_series', organizer, participant);
    const orgId = org.id(organizer);
    const partId = org.id(participant);
    // The latest meeting held was 1 to 3 days ago (a weekly pair) or up to eight (the rest), so every pair has one within the last three weeks and
    // the next, a whole cadence after it, is still ahead; the one after that is booked as well. Weeks apart keep them all on weekdays.
    const latest = weekdayOnOrBefore(A - 1 - ((p * 3) % (step === 7 ? 3 : 8)));
    const slots: { n: number; day: DayNumber; state: 'completed' | 'cancelled' | 'scheduled' }[] = [
      { n: 0, day: latest - step, state: 'completed' },
      { n: 1, day: latest, state: `${organizer}|${participant}` === CANCELLED_PAIR ? 'cancelled' : 'completed' },
      { n: 2, day: latest + step, state: 'scheduled' },
      { n: 3, day: latest + 2 * step, state: 'scheduled' },
    ];
    if (light) slots.splice(0, 4, ...slots.filter((slot) => slot.n === 1 || slot.n === 2));
    // a meeting in the past that never happened stays "scheduled" in the data; the app lists it under Past, as not held
    if (`${organizer}|${participant}` === MISSED_PAIR) slots.push({ n: 4, day: latest - Math.floor(step / 2), state: 'scheduled' });
    for (const slot of slots) {
      const id = seedId('ws_meeting', organizer, participant, slot.n);
      const when = at(slot.day, 10, 30);
      w.insert('ws_meeting', {
        id,
        organizer_person_id: orgId,
        participant_person_id: partId,
        scheduled_on: isoDate(slot.day),
        start_time: ['10:30', '11:00', '15:00', '16:30'][p % 4] ?? '10:30',
        cadence,
        series_id: series,
        state: slot.state,
        completed_at: slot.state === 'completed' ? at(slot.day, 11, 20) : null,
        created_at: at(Math.min(slot.day - 7, A - 2), 10),
        updated_at: slot.state === 'scheduled' ? at(Math.min(slot.day - 7, A - 1), 9) : when,
      });
      if (slot.state === 'cancelled' || slot.n === 4) continue;
      const done = slot.state === 'completed';
      const created = at(Math.min(slot.day - 3, A - 1), 9);
      const businessDay = isoDate(Math.min(slot.day - 3, A - 1));
      const points = light ? slot.n : slot.n === 3 ? 1 : 2 + ((p + slot.n) % 3);
      for (let k = 0; k < points; k++) {
        const itemId = seedId('ws_meeting_item', id, 'point', k);
        w.insert(
          'ws_meeting_item',
          {
            id: itemId,
            meeting_id: id,
            kind: 'talking_point',
            text_ct: sealedRow('ws_meeting_item', 'text_ct', itemId, 1, TALKING_POINTS[(p + slot.n * 3 + k) % TALKING_POINTS.length] ?? '', businessDay),
            author_person_id: k % 2 === 0 ? orgId : partId,
            owner_person_id: null,
            due_on: null,
            done: done ? 1 : 0,
            ordinal: k,
            carried_from_item_id: null,
            created_at: created,
            updated_at: created,
          },
          'content',
        );
      }
      // Action items are due after the meeting they came from. The last meeting held has one done and one still open (a few days after it, so on some
      // pairs it is late); the meeting ahead has two still to do; the one after has none yet.
      const actions = light ? 1 : slot.n === 3 ? 0 : done && slot.n === 0 ? 1 : 2;
      for (let k = 0; k < actions; k++) {
        const itemId = seedId('ws_meeting_item', id, 'action', k);
        const owner = k % 2 === 0 ? partId : orgId;
        const due = weekdayOnOrAfter(slot.day + (done ? 3 : 4 + k * 4));
        const finished = done && (light ? hashOf(`${participant}|action`) % 3 !== 0 : slot.n === 0 || k === 0);
        w.insert(
          'ws_meeting_item',
          {
            id: itemId,
            meeting_id: id,
            kind: 'action_item',
            text_ct: sealedRow('ws_meeting_item', 'text_ct', itemId, 1, ACTION_ITEMS[(p * 2 + slot.n + k) % ACTION_ITEMS.length] ?? '', businessDay),
            author_person_id: orgId,
            owner_person_id: owner,
            due_on: isoDate(due),
            done: finished ? 1 : 0,
            ordinal: points + k,
            carried_from_item_id: null,
            created_at: created,
            updated_at: created,
          },
          'content',
        );
      }
      if (slot.n === 3 || (light && slot.n === 2)) continue;
      // a shared note on every meeting that has happened or is coming; a private one from the organizer on most
      const sharedId = seedId('ws_meeting_note', id, 'shared');
      w.insert(
        'ws_meeting_note',
        {
          id: sharedId,
          meeting_id: id,
          author_person_id: orgId,
          visibility: 'shared',
          body_ct: sealedRow('ws_meeting_note', 'body_ct', sharedId, 1, SHARED_NOTES[(p + slot.n) % SHARED_NOTES.length] ?? '', businessDay),
          created_at: created,
          updated_at: created,
        },
        'content',
      );
      if ((p + slot.n) % 3 !== 2) {
        const privateId = seedId('ws_meeting_note', id, 'private', 'organizer');
        w.insert(
          'ws_meeting_note',
          {
            id: privateId,
            meeting_id: id,
            author_person_id: orgId,
            visibility: 'private',
            body_ct: sealedRow('ws_meeting_note', 'body_ct', privateId, 1, PRIVATE_NOTES[(p + slot.n) % PRIVATE_NOTES.length] ?? '', businessDay),
            created_at: created,
            updated_at: created,
          },
          'content',
        );
      }
    }
  }
}

interface Reviewer {
  readonly key: string;
  readonly relationship: 'self' | 'manager' | 'peer' | 'report' | 'other';
  readonly state: 'pending' | 'submitted' | 'declined';
}

function writeFeedback(w: SeedWriter, org: Org, A: DayNumber, at: (d: DayNumber, h: number, m?: number) => string): void {
  const questions = JSON.stringify(FEEDBACK_QUESTIONS);
  const request = (n: string, subject: string, by: string, title: string, state: 'open' | 'released' | 'closed', anonymity: 'anonymous' | 'named', created: DayNumber, due: DayNumber, reviewers: readonly Reviewer[]): void => {
    const id = seedId('ws_feedback_request', n);
    const released = state === 'released';
    w.insert('ws_feedback_request', {
      id,
      subject_person_id: org.id(subject),
      requested_by_person_id: org.id(by),
      kind: 'request',
      title,
      questions_json: questions,
      due_on: isoDate(weekdayOnOrBefore(due)),
      anonymity,
      state,
      released_at: released ? at(A - 3, 16) : null,
      released_by_person_id: released ? org.id(by) : null,
      created_at: at(created, 10),
      updated_at: released ? at(A - 3, 16) : at(created + 2, 10),
    });
    for (const [i, reviewer] of reviewers.entries()) {
      const rid = seedId('ws_feedback_reviewer', n, reviewer.key);
      const base = { id: rid, request_id: id, reviewer_person_id: org.id(reviewer.key), relationship: reviewer.relationship, state: reviewer.state, created_at: at(created, 10), updated_at: at(created + 3 + i, 12) };
      if (reviewer.state === 'submitted') {
        const answers = FEEDBACK_QUESTIONS.map((q, qi) =>
          q.kind === 'rating'
            ? { questionId: q.id, rating: 3 + ((i + qi) % 3), text: null }
            : q.id === 'keep_doing'
              ? { questionId: q.id, rating: null, text: KEEP[i % KEEP.length] ?? '' }
              : { questionId: q.id, rating: null, text: DIFFERENTLY[i % DIFFERENTLY.length] ?? '' },
        );
        w.insert(
          'ws_feedback_reviewer',
          {
            ...base,
            answers_ct: sealedRow('ws_feedback_reviewer', 'answers_ct', rid, 1, JSON.stringify(answers), isoDate(created + 3 + i)),
            decline_reason: null,
            submitted_at: at(created + 3 + i, 12),
          },
          'content',
        );
      } else {
        w.insert('ws_feedback_reviewer', { ...base, answers_ct: null, decline_reason: reviewer.state === 'declined' ? 'I have not worked with them closely enough.' : null, submitted_at: null });
      }
    }
  };

  // released: everyone answered, so the subject reads the summary (three peers, so that group shows)
  request('released-1', 'tech.engineer.07', 'tech.manager.a', 'Feedback for Tech Engineer 07', 'released', 'anonymous', A - 24, A - 8, [
    { key: 'tech.engineer.07', relationship: 'self', state: 'submitted' },
    { key: 'tech.manager.a', relationship: 'manager', state: 'submitted' },
    { key: 'tech.engineer.01', relationship: 'peer', state: 'submitted' },
    { key: 'tech.engineer.02', relationship: 'peer', state: 'submitted' },
    { key: 'tech.engineer.03', relationship: 'peer', state: 'submitted' },
    { key: 'tech.engineer.04', relationship: 'peer', state: 'declined' },
  ]);
  request('released-2', 'product.member.01', 'product.manager.a', 'Feedback for Product Member 01', 'released', 'named', A - 30, A - 12, [
    { key: 'product.member.01', relationship: 'self', state: 'submitted' },
    { key: 'product.manager.a', relationship: 'manager', state: 'submitted' },
    { key: 'product.member.02', relationship: 'peer', state: 'submitted' },
    { key: 'product.member.03', relationship: 'peer', state: 'submitted' },
  ]);
  // open: some answers in, some still owed, one due soon, one a little late
  request('open-1', 'tech.engineer.08', 'tech.manager.b', 'Feedback for Tech Engineer 08', 'open', 'anonymous', A - 4, A + 9, [
    { key: 'tech.manager.b', relationship: 'manager', state: 'submitted' },
    { key: 'tech.engineer.09', relationship: 'peer', state: 'submitted' },
    { key: 'tech.engineer.10', relationship: 'peer', state: 'pending' },
    { key: 'people.hr.admin.a', relationship: 'peer', state: 'pending' },
  ]);
  request('open-2', 'pod.a.member.01', 'pod.manager.a', 'Feedback for Pod A Member 01', 'open', 'named', A - 12, A - 1, [
    { key: 'pod.manager.a', relationship: 'manager', state: 'submitted' },
    { key: 'pod.a.member.02', relationship: 'peer', state: 'pending' },
    { key: 'people.hr.admin.a', relationship: 'peer', state: 'pending' },
  ]);
  request('open-3', 'tech.manager.a', 'tech.head', 'Feedback for Tech Manager A', 'open', 'anonymous', A - 2, A + 12, [
    { key: 'tech.head', relationship: 'manager', state: 'pending' },
    { key: 'tech.engineer.07', relationship: 'report', state: 'pending' },
    { key: 'tech.engineer.01', relationship: 'report', state: 'submitted' },
  ]);
  // given without being asked: one note, named, shared with the manager
  const given = (n: string, subject: string, by: string, relationship: 'manager' | 'peer' | 'report', shared: boolean, day: DayNumber, note: string): void => {
    const id = seedId('ws_feedback_request', n);
    const rid = seedId('ws_feedback_reviewer', n, by);
    const qs = JSON.stringify([
      { id: 'note', kind: 'text', text: 'Feedback', required: true },
      ...(shared ? [{ id: 'shared_with_manager', kind: 'text', text: 'Shared with the manager', required: false }] : []),
    ]);
    w.insert('ws_feedback_request', {
      id,
      subject_person_id: org.id(subject),
      requested_by_person_id: org.id(by),
      kind: 'given',
      title: 'Feedback given',
      questions_json: qs,
      due_on: null,
      anonymity: 'named',
      state: 'released',
      released_at: at(day, 15),
      released_by_person_id: org.id(by),
      created_at: at(day, 15),
      updated_at: at(day, 15),
    });
    w.insert(
      'ws_feedback_reviewer',
      {
        id: rid,
        request_id: id,
        reviewer_person_id: org.id(by),
        relationship,
        state: 'submitted',
        answers_ct: sealedRow('ws_feedback_reviewer', 'answers_ct', rid, 1, JSON.stringify([{ questionId: 'note', rating: null, text: note }]), isoDate(day)),
        decline_reason: null,
        submitted_at: at(day, 15),
        created_at: at(day, 15),
        updated_at: at(day, 15),
      },
      'content',
    );
  };
  given('given-1', 'tech.engineer.07', 'people.hr.admin.a', 'peer', true, A - 5, 'Thank you for the careful review last week. It saved us a late fix.');
  given('given-2', 'tech.engineer.01', 'tech.engineer.07', 'peer', false, A - 9, 'The pairing session on the migration was really useful.');
  given('given-3', 'tech.manager.a', 'tech.engineer.07', 'report', true, A - 14, 'The weekly notes make it easy to know what is expected of us.');

  // Each of Tech Manager A's reports has feedback in all three ways, so their person page shows what they were sent (released), what they asked for
  // and what they gave. Tech Manager A is a reviewer on each, so Given lists what he has submitted as well as what he gave unasked.
  const reports = org.people
    .filter((p) => p.status === 'active' && org.managerOn(p.spec.key, A) === 'tech.manager.a')
    .map((p) => p.spec.key)
    .sort();
  const around = (i: number, by: number): string => reports[(i + by) % reports.length] as string;
  for (const [i, key] of reports.entries()) {
    const name = org.get(key).spec.name;
    if (key !== 'tech.engineer.07') {
      request(`released-r-${key}`, key, 'tech.manager.a', `Feedback for ${name}`, 'released', 'named', A - 28 - i, A - 14 - i, [
        { key, relationship: 'self', state: 'submitted' },
        { key: 'tech.manager.a', relationship: 'manager', state: 'submitted' },
        { key: around(i, 1), relationship: 'peer', state: 'submitted' },
        { key: around(i, 2), relationship: 'peer', state: 'submitted' },
      ]);
    }
    request(`asked-r-${key}`, key, key, `Feedback for ${name}`, 'open', 'anonymous', A - 4 - (i % 3), A + 8 + (i % 4), [
      { key: 'tech.manager.a', relationship: 'manager', state: 'pending' },
      { key: around(i, 3), relationship: 'peer', state: 'submitted' },
      { key: around(i, 4), relationship: 'peer', state: 'pending' },
    ]);
    given(`given-r-${key}`, around(i, 1), key, 'peer', true, A - 4 - i, 'Thank you for taking the time to walk me through that change.');
  }
  given('given-m-1', 'tech.engineer.04', 'tech.manager.a', 'manager', true, A - 6, 'The coverage work this month made the next release much calmer.');
  given('given-m-2', 'tech.engineer.01', 'tech.manager.a', 'manager', false, A - 12, 'Please raise blockers in the channel earlier; people want to help.');

  // The heads and the people team have feedback too: what they gave their people, and a released request about each head and the admin, so their
  // Given and About me are not empty.
  given('given-h-1', 'tech.manager.a', 'tech.head', 'manager', true, A - 8, 'You handled the hiring plan calmly. Please keep sharing the reasoning with the team.');
  given('given-h-2', 'tech.manager.b', 'tech.head', 'manager', false, A - 15, 'The roadmap review went well. Bring the risks to the next one.');
  given('given-l-1', 'tech.head', 'leadership.member.a', 'manager', true, A - 7, 'Thank you for the clear priorities this quarter.');
  given('given-l-2', 'product.head', 'leadership.member.a', 'manager', true, A - 20, 'The planning session gave every team what it needed.');
  given('given-a-1', 'tech.engineer.04', 'people.hr.admin.a', 'peer', true, A - 11, 'The onboarding checklist saved us a week.');
  request('released-head', 'tech.head', 'leadership.member.a', 'Feedback for Tech Head', 'released', 'anonymous', A - 30, A - 14, [
    { key: 'tech.head', relationship: 'self', state: 'submitted' },
    { key: 'leadership.member.a', relationship: 'manager', state: 'submitted' },
    { key: 'tech.manager.a', relationship: 'report', state: 'submitted' },
    { key: 'tech.manager.b', relationship: 'report', state: 'submitted' },
    { key: 'tech.manager.c', relationship: 'report', state: 'submitted' },
  ]);
  request('released-lead', 'leadership.member.a', 'people.hr.sponsor', 'Feedback for Leadership Member A', 'released', 'anonymous', A - 31, A - 15, [
    { key: 'leadership.member.a', relationship: 'self', state: 'submitted' },
    { key: 'tech.head', relationship: 'report', state: 'submitted' },
    { key: 'product.head', relationship: 'report', state: 'submitted' },
    { key: 'marketing.head', relationship: 'report', state: 'submitted' },
  ]);
  request('released-admin', 'people.hr.admin.a', 'people.hr.sponsor', 'Feedback for HR Admin A', 'released', 'named', A - 33, A - 16, [
    { key: 'people.hr.admin.a', relationship: 'self', state: 'submitted' },
    { key: 'people.hr.sponsor', relationship: 'manager', state: 'submitted' },
    { key: 'people.hr.admin.b', relationship: 'peer', state: 'submitted' },
    { key: 'people.hrbp', relationship: 'peer', state: 'submitted' },
  ]);
}
