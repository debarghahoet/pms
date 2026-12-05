// The monthly check-in loop (08 §5.4; D4, D9; WI-LL-07): Tech's and Marketing's check-ins in each seeded month, so
// the loop shows mid-way: last month closed (most submitted and acknowledged, some missed), this month's grace
// period with drafts in progress, the new month just open. Records, versions, action items and acknowledgements
// carry content, so they are in the content tier (§12.2's AADs); what holds none is plain.
import { type Planned, planAssignment, writeAssignment } from './assignments.ts';
import type { SeedCycle } from './cycles.ts';
import { rng, seedId } from './ids.ts';
import { type Org, programmeId } from './org.ts';
import { programmeVersionId } from './programmes.ts';
import { type DayNumber, isoDate, ist } from './time.ts';
import { sealedRow, type SeedWriter } from './writer.ts';

const POINTERS = [
  'Delivered the planned work for the month; the release went out without a rollback.',
  'Reviews were thorough and on time; keep pairing on the harder changes.',
  'Handled the on-call week calmly and wrote up both incidents.',
  'The new module is well documented; share the notes with the wider team.',
  'Estimates are improving; break large items down earlier in the sprint.',
  'Helped a newer colleague become productive in their first weeks.',
  'Raised a delivery risk early, which saved the team a week of rework.',
  'Next month, focus on test coverage for the reporting changes.',
  'Campaign briefs were clear and arrived ahead of the deadline.',
  'Stakeholder updates are regular and concise; keep that rhythm.',
];
const ACTIONS = [
  'Write up the design notes before the next sprint starts',
  'Pair with a senior colleague on the data migration',
  'Finish the onboarding guide for the team',
  'Set up a monthly demo with the stakeholders',
  'Shadow the on-call rotation for one week',
];
const CONCERN = 'Two deliverables slipped this month; we agreed a recovery plan and a check-in in two weeks.';
const ACK_COMMENT = 'Thanks, agreed on the actions.';

/** Writes every monthly check-in assignment; the submitted and in-progress ones with their records. */
export function writeCheckins(w: SeedWriter, org: Org, cycles: readonly SeedCycle[]): void {
  for (const cycle of cycles) {
    if (cycle.family !== 'monthly' || cycle.state === 'scheduled') continue;
    const component = cycle.components[0];
    if (!component) continue;
    for (const p of cycle.participants) {
      if (p.eligibility !== 'eligible' && p.eligibility !== 'conversation_only') continue;
      const planned = planAssignment(org, cycle, component, p);
      const assignment = writeAssignment(w, org, planned.plan);
      if (planned.plan.state === 'submitted' || planned.plan.state === 'in_progress') writeRecord(w, org, cycle, assignment, planned);
    }
  }
}

function writeRecord(w: SeedWriter, org: Org, cycle: SeedCycle, assignmentId: string, planned: Planned): void {
  const { plan, startDay, submitDay } = planned;
  if (startDay === undefined) return;
  const subject = plan.participant.person;
  const author = org.id(plan.accountable);
  const r = rng(`record|${assignmentId}`);
  const id = seedId('record', assignmentId);
  const record = {
    id,
    kind: 'checkin',
    programme_id: programmeId(cycle.programme),
    programme_version_id: programmeVersionId(cycle.programme),
    cycle_id: cycle.id,
    assignment_id: assignmentId,
    component_key: plan.component.key,
    subject_person_id: subject.id,
    author_person_id: author,
    accountable_person_id: author,
    created_at: plan.startedAt ?? ist(startDay, 14, 0),
  };

  if (submitDay === undefined) {
    // A draft in progress: author-only until submitted (AZ-55 a); its AAD names the row's version after the save
    const draft = JSON.stringify({ conversation_date: isoDate(startDay), pointers: [POINTERS[r.int(0, POINTERS.length - 1)]] });
    w.insert(
      'record',
      {
        ...record,
        record_on: isoDate(startDay),
        state: 'draft',
        current_seq: 0,
        draft_ct: sealedRow('record', 'draft_ct', id, 1, draft, isoDate(startDay)),
        draft_saved_at: record.created_at,
        updated_at: record.created_at,
        version: 1,
      },
      'content',
    );
    w.link('assignment', assignmentId, 'record_id', id, record.created_at, 'content');
    return;
  }

  const on: DayNumber = Math.max(cycle.openDay, submitDay - r.int(0, 2));
  const concern = r.chance(0.12) ? 1 : 0;
  const submittedAt = plan.submittedAt ?? ist(submitDay, 16, 30);
  const items: string[] = [];
  const itemCount = r.int(0, 2);
  const lastCycle = cycle.state === 'closed';
  const ackDue = submitDay + 7;
  const ackDay = submitDay + r.int(1, 9);
  const acknowledged = ackDay < org.asOf && r.chance(0.8);
  w.insert(
    'record',
    {
      ...record,
      record_on: isoDate(on),
      state: 'submitted',
      current_seq: 1,
      concern_flag: concern,
      ack_state: acknowledged ? 'acknowledged' : 'awaiting',
      ack_due_on: isoDate(ackDue),
      first_submitted_at: submittedAt,
      updated_at: acknowledged ? ist(ackDay, 12, 0) : submittedAt,
      version: acknowledged ? 3 : 2,
    },
    'content',
  );
  for (let i = 0; i < itemCount; i++) {
    const itemId = seedId('action_item', id, i);
    items.push(itemId);
    w.insert(
      'action_item',
      {
        id: itemId,
        subject_person_id: subject.id,
        origin_record_id: id,
        origin_seq: 1,
        owner: i === 0 ? 'self' : 'manager',
        text_ct: sealedRow('action_item', 'text_ct', itemId, 1, ACTIONS[r.int(0, ACTIONS.length - 1)] ?? '', isoDate(on)),
        due_on: isoDate(on + 21),
        state: lastCycle ? 'done' : 'open',
        created_on: isoDate(on),
        created_at: submittedAt,
        updated_at: submittedAt,
      },
      'content',
    );
  }
  const pointers = [0, 1, 2].slice(0, r.int(2, 3)).map(() => POINTERS[r.int(0, POINTERS.length - 1)]);
  const content = {
    conversation_date: isoDate(on),
    pointers,
    concern_flag: concern ? { raised: true, note: CONCERN } : { raised: false },
    action_items: items,
  };
  w.insert(
    'record_version',
    {
      record_id: id,
      seq: 1,
      subject_person_id: subject.id,
      record_on: isoDate(on),
      content_ct: sealedRow('record_version', 'content_ct', id, 1, JSON.stringify(content), isoDate(on)),
      concern_flag: concern,
      action_items_open: lastCycle ? 0 : itemCount,
      submitted_by_person_id: author,
      submitted_at: submittedAt,
    },
    'content',
  );
  w.link('assignment', assignmentId, 'record_id', id, submittedAt, 'content');
  if (acknowledged) {
    const ackId = seedId('acknowledgement', id, 1);
    w.insert(
      'acknowledgement',
      {
        id: ackId,
        target_type: 'record',
        target_id: id,
        target_seq: 1,
        subject_person_id: subject.id,
        comment_ct: r.chance(0.3) ? sealedRow('acknowledgement', 'comment_ct', ackId, 1, ACK_COMMENT, isoDate(ackDay)) : null,
        acknowledged_at: ist(ackDay, 12, 0),
        due_on: isoDate(ackDue),
        late: ackDay > ackDue ? 1 : 0,
      },
      'content',
    );
  }
}
