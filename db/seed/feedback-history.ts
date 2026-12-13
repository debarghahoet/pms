// The feedback history: 360 requests that were answered and released, and notes given unasked, in Q2 and Q3 2026 and the weeks of Q4 before the feedback
// the seed writes around the as-of day (workspace.ts). Without it every count of feedback on Home, My team and Insights equals its figure ("2 / +2 vs last
// quarter"). Each person has a habit (more feedback lately, less, or the same) so some counts rise from one quarter to the next and some fall. Everything
// here is answered and released, so nothing is owed and no task or "late" row comes of it. Synthetic: role labels only, deterministic, idempotent.
import { DIFFERENTLY, FEEDBACK_QUESTIONS, KEEP } from './feedback-text.ts';
import { seedId } from './ids.ts';
import { HISTORY_FROM, hashOf, weekdayOnOrBefore } from './meeting-plan.ts';
import type { Org } from './org.ts';
import { type DayNumber, isoDate, ist, parseIsoDate } from './time.ts';
import { sealedRow, type SeedWriter } from './writer.ts';

type Style = 'up' | 'down' | 'flat';
const STYLES: readonly Style[] = ['up', 'down', 'flat'];

/** The quarters of the history: the first day of each and the last day on which anything is written for it (the last of Q4 is the day before the as-of
 * weeks, which the feedback of workspace.ts covers). Index 0 is Q2 2026, 1 is Q3, 2 is the part of Q4 before. */
const SPANS: readonly (readonly [from: string, to: string])[] = [
  [HISTORY_FROM, '2026-06-30'],
  ['2026-07-01', '2026-09-30'],
  ['2026-10-01', '2026-12-31'],
];

/** Notes a person gave unasked, and 360 requests about them that were released, in each span, by the person's habit. */
const GIVEN: Readonly<Record<Style, readonly number[]>> = { up: [1, 2, 1], down: [3, 3, 0], flat: [2, 2, 1] };
const REQUESTS: Readonly<Record<Style, readonly number[]>> = { up: [0, 1, 1], down: [2, 2, 0], flat: [1, 1, 0] };

/** Habits set by hand for the people the screens open as, so their change from last quarter is a clear one: [key, given style, request style]. */
const OVERRIDES: Readonly<Record<string, readonly [Style, Style]>> = {
  'tech.engineer.07': ['down', 'down'],
  'tech.manager.a': ['down', 'flat'],
  'people.hr.admin.a': ['up', 'down'],
  'tech.head': ['flat', 'up'],
  'leadership.member.a': ['up', 'flat'],
  'product.member.01': ['down', 'down'],
};

const NOTES = [
  'Thank you for the careful review last week.',
  'The walk-through you gave the team made the change easy to follow.',
  'You picked up the handover without being asked. It helped.',
  'The weekly notes make it easy to know what is expected.',
  'Please raise blockers in the channel earlier; people want to help.',
  'The pairing session was really useful.',
];

export function writeFeedbackHistory(w: SeedWriter, org: Org): void {
  const A: DayNumber = org.asOf;
  const at = (day: DayNumber, hh: number, mm = 0) => ist(day, hh, mm);
  const questions = JSON.stringify(FEEDBACK_QUESTIONS);
  const people = org.people.filter((p) => p.status === 'active' && p.spec.manager !== undefined && org.managerOn(p.spec.key, A) !== undefined && org.get(org.managerOn(p.spec.key, A) as string).status === 'active');
  const byManager = new Map<string, string[]>();
  for (const p of people) {
    const m = org.managerOn(p.spec.key, A) as string;
    byManager.set(m, [...(byManager.get(m) ?? []), p.spec.key]);
  }

  for (const person of people) {
    const key = person.spec.key;
    const manager = org.managerOn(key, A) as string;
    const peers = (byManager.get(manager) ?? []).filter((k) => k !== key).sort();
    const [givenStyle, requestStyle] = OVERRIDES[key] ?? [STYLES[hashOf(`given-style|${key}`) % 3] as Style, STYLES[hashOf(`request-style|${key}`) % 3] as Style];
    for (const [qi, [fromIso, toIso]] of SPANS.entries()) {
      // a day inside the span that leaves room for a release, and ends before the weeks workspace.ts writes
      const from = parseIsoDate(fromIso) + 3;
      const to = Math.min(parseIsoDate(toIso) - 12, A - 36);
      if (to < from) continue;
      const dayFor = (salt: string): DayNumber => weekdayOnOrBefore(from + (hashOf(`day|${key}|${qi}|${salt}`) % (to - from + 1)));
      const note = (k: number): void => {
        const day = dayFor(`given|${k}`);
        const subject = k % 2 === 0 || peers.length === 0 ? manager : (peers[hashOf(`peer|${key}|${qi}|${k}`) % peers.length] as string);
        const id = seedId('ws_feedback_request', 'history', 'given', key, qi, k);
        const rid = seedId('ws_feedback_reviewer', 'history', 'given', key, qi, k);
        const shared = hashOf(`shared|${key}|${qi}|${k}`) % 2 === 0;
        w.insert('ws_feedback_request', {
          id,
          subject_person_id: org.id(subject),
          requested_by_person_id: org.id(key),
          kind: 'given',
          title: 'Feedback given',
          questions_json: JSON.stringify([
            { id: 'note', kind: 'text', text: 'Feedback', required: true },
            ...(shared ? [{ id: 'shared_with_manager', kind: 'text', text: 'Shared with the manager', required: false }] : []),
          ]),
          due_on: null,
          anonymity: 'named',
          state: 'released',
          released_at: at(day, 15),
          released_by_person_id: org.id(key),
          created_at: at(day, 15),
          updated_at: at(day, 15),
        });
        w.insert(
          'ws_feedback_reviewer',
          {
            id: rid,
            request_id: id,
            reviewer_person_id: org.id(key),
            relationship: subject === manager ? 'report' : 'peer',
            state: 'submitted',
            answers_ct: sealedRow('ws_feedback_reviewer', 'answers_ct', rid, 1, JSON.stringify([{ questionId: 'note', rating: null, text: NOTES[hashOf(`note|${key}|${qi}|${k}`) % NOTES.length] ?? '' }]), isoDate(day)),
            decline_reason: null,
            submitted_at: at(day, 15),
            created_at: at(day, 15),
            updated_at: at(day, 15),
          },
          'content',
        );
      };
      for (let k = 0; k < (GIVEN[givenStyle][qi] ?? 0); k++) note(k);

      // a 360 request about them from their manager, answered by themselves, their manager and a peer, and released nine days on
      for (let k = 0; k < (REQUESTS[requestStyle][qi] ?? 0); k++) {
        const created = dayFor(`request|${k}`);
        const released = weekdayOnOrBefore(created + 9);
        const id = seedId('ws_feedback_request', 'history', 'request', key, qi, k);
        w.insert('ws_feedback_request', {
          id,
          subject_person_id: org.id(key),
          requested_by_person_id: org.id(manager),
          kind: 'request',
          title: `Feedback for ${person.spec.name}`,
          questions_json: questions,
          due_on: isoDate(weekdayOnOrBefore(created + 7)),
          anonymity: hashOf(`anonymity|${key}|${qi}|${k}`) % 2 === 0 ? 'anonymous' : 'named',
          state: 'released',
          released_at: at(released, 16),
          released_by_person_id: org.id(manager),
          created_at: at(created, 10),
          updated_at: at(released, 16),
        });
        const reviewers: readonly (readonly [string, 'self' | 'manager' | 'peer'])[] = [
          [key, 'self'],
          [manager, 'manager'],
          ...(peers.length === 0 ? [] : [[peers[hashOf(`reviewer|${key}|${qi}|${k}`) % peers.length] as string, 'peer'] as const]),
        ];
        for (const [i, [reviewer, relationship]] of reviewers.entries()) {
          const rid = seedId('ws_feedback_reviewer', 'history', 'request', key, qi, k, reviewer);
          const answered = weekdayOnOrBefore(created + 3 + i);
          const answers = FEEDBACK_QUESTIONS.map((q, qn) =>
            q.kind === 'rating'
              ? { questionId: q.id, rating: 3 + ((i + qn) % 3), text: null }
              : q.id === 'keep_doing'
                ? { questionId: q.id, rating: null, text: KEEP[i % KEEP.length] ?? '' }
                : { questionId: q.id, rating: null, text: DIFFERENTLY[i % DIFFERENTLY.length] ?? '' },
          );
          w.insert(
            'ws_feedback_reviewer',
            {
              id: rid,
              request_id: id,
              reviewer_person_id: org.id(reviewer),
              relationship,
              state: 'submitted',
              answers_ct: sealedRow('ws_feedback_reviewer', 'answers_ct', rid, 1, JSON.stringify(answers), isoDate(answered)),
              decline_reason: null,
              submitted_at: at(answered, 12),
              created_at: at(created, 10),
              updated_at: at(answered, 12),
            },
            'content',
          );
        }
      }
    }
  }
}
