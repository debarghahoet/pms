// Assignments and their event history (08 §5.3, §5.4; WI-LL-07), shared by the loops. An assignment whose work holds
// content (submitted, or a draft in progress) goes in the content tier with that work; one without (pending, missed,
// waived) is plain, so the plain tier alone is a consistent "nothing submitted yet" view of each open cycle.
import type { FamilyComponent, Participant, SeedCycle } from './cycles.ts';
import { rng, seedId } from './ids.ts';
import { type Org, programmeId } from './org.ts';
import { type DayNumber, ist, parseIsoDate } from './time.ts';
import type { SeedWriter, Tier } from './writer.ts';

export type AssignmentState = 'pending' | 'in_progress' | 'submitted' | 'missed' | 'waived';

export interface AssignmentPlan {
  readonly cycle: SeedCycle;
  readonly component: FamilyComponent;
  readonly participant: Participant;
  readonly state: AssignmentState;
  /** The accountable person's key now: the frozen reviewer, or whom HR reassigned it to. */
  readonly accountable: string;
  readonly startedAt?: string;
  readonly submittedAt?: string;
  readonly reassigned?: { readonly at: string; readonly from: string; readonly to: string };
  readonly waived?: { readonly at: string; readonly reason: 'on_notice' | 'exited' };
  /** The tier, where the work holds no content (the weekly review): plain whatever the state. */
  readonly tier?: Tier;
}

export const assignmentId = (cycle: SeedCycle, component: FamilyComponent, subjectKey: string) =>
  seedId('assignment', cycle.id, component.kind, subjectKey);

export interface Planned {
  readonly plan: AssignmentPlan;
  readonly startDay?: DayNumber;
  readonly submitDay?: DayNumber;
}

/**
 * Where one assignment stands at the as-of day, drawn per assignment so it doesn't shift when others change. A
 * subject's notice or exit inside the window waives it (§5.1); a reviewer's exit inside it moves it to the succession
 * reviewer, as HR would (API-036). A closed window is mostly submitted, the rest missed; an open one is submitted in
 * proportion to the time gone, with some drafts in progress; a window not yet open is pending.
 */
export function planAssignment(org: Org, cycle: SeedCycle, component: FamilyComponent, participant: Participant, closedSubmitted = 0.85): Planned {
  const A = org.asOf;
  const win = cycle.windows.get(component.window);
  if (!win) throw new Error(`seed: ${cycle.id} has no ${component.window} window`);
  const subject = participant.person;
  const r = rng(`assignment|${cycle.id}|${component.kind}|${subject.spec.key}`);
  const base = { cycle, component, participant };
  let accountable = participant.reviewer;
  let reassigned: AssignmentPlan['reassigned'];
  let earliest = win.openDay;
  const reviewerExit = org.get(participant.reviewer).exitedOn;
  if (component.actor === 'reviewer' && reviewerExit) {
    const x = parseIsoDate(reviewerExit);
    if (x >= cycle.openDay && x <= win.closeDay && x < A) {
      const to = org.managerOn(subject.spec.key, x + 1) ?? org.headOf(subject.spec.dept);
      reassigned = { at: ist(x + 1, 11, 0), from: participant.reviewer, to };
      accountable = to;
      earliest = Math.max(earliest, x + 1);
    }
  }
  const lifeEvents: [string | null, 'on_notice' | 'exited'][] = [
    [subject.onNoticeSince, 'on_notice'],
    [subject.exitedOn, 'exited'],
  ];
  for (const [on, reason] of lifeEvents) {
    const d = on === null ? NaN : parseIsoDate(on);
    if (d >= cycle.openDay && d <= win.closeDay && d < A) {
      return { plan: { ...base, state: 'waived', accountable, ...(reassigned ? { reassigned } : {}), waived: { at: ist(d, 10, 0), reason } } };
    }
  }
  const latest = win.state === 'closed' ? Math.min(win.closeDay, win.dueDay + 3) : A - 1;
  let state: AssignmentState;
  if (win.state === 'scheduled') state = 'pending';
  else if (win.state === 'closed') state = r.chance(closedSubmitted) ? 'submitted' : 'missed';
  else {
    const f = Math.min(1, Math.max(0, (A - win.openDay) / Math.max(1, win.dueDay - win.openDay)));
    const u = r.next();
    state = u < 0.75 * f ? 'submitted' : f > 0.2 && u < 0.75 * f + 0.1 ? 'in_progress' : 'pending';
  }
  if ((state === 'submitted' || state === 'in_progress') && latest < earliest) state = win.state === 'closed' ? 'missed' : 'pending';
  const withReassign = reassigned ? { reassigned } : {};
  if (state !== 'submitted' && state !== 'in_progress') return { plan: { ...base, state, accountable, ...withReassign } };
  const last = r.int(earliest, latest);
  const startDay = Math.max(earliest, last - r.int(0, 1));
  const startedAt = ist(startDay, 14, 0);
  if (state === 'in_progress') return { plan: { ...base, state, accountable, startedAt, ...withReassign }, startDay };
  return { plan: { ...base, state, accountable, startedAt, submittedAt: ist(last, 16, 30), ...withReassign }, startDay, submitDay: last };
}

/** Product's quarterly reviews (§5.3) while a review cycle is open: plain only, since the seed writes no review
 * records yet, so each assignment is pending, missed once its window closed, or waived (§5.1). */
export function writeReviewAssignments(w: SeedWriter, org: Org, cycles: readonly SeedCycle[]): void {
  for (const cycle of cycles) {
    if (cycle.family !== 'quarterly' || cycle.state === 'scheduled') continue;
    for (const p of cycle.participants) {
      if (p.eligibility !== 'eligible' && p.eligibility !== 'conversation_only') continue;
      for (const component of cycle.components) {
        const { plan } = planAssignment(org, cycle, component, p);
        const closed = cycle.windows.get(component.window)?.state === 'closed';
        const state = plan.state === 'waived' ? 'waived' : closed ? 'missed' : 'pending';
        writeAssignment(w, org, {
          cycle,
          component,
          participant: p,
          state,
          accountable: plan.accountable,
          ...(plan.reassigned ? { reassigned: plan.reassigned } : {}),
          ...(plan.waived ? { waived: plan.waived } : {}),
        });
      }
    }
  }
}

/** Writes the assignment, its events and any system waiver; returns the assignment id. */
export function writeAssignment(w: SeedWriter, org: Org, plan: AssignmentPlan): string {
  const { cycle, component, participant, state } = plan;
  const subject = participant.person;
  const tier: Tier = plan.tier ?? (state === 'submitted' || state === 'in_progress' ? 'content' : 'plain');
  const window = cycle.windows.get(component.window);
  if (!window || !cycle.openedAt) throw new Error(`seed: ${cycle.id} has no open ${component.window} window`);
  const id = assignmentId(cycle, component, subject.spec.key);
  const actor = component.actor === 'self' ? subject.spec.key : plan.accountable;

  const events: { event: string; at: string; actor: string | null; from?: string; to?: string; reason?: string }[] = [
    { event: 'created', at: cycle.openedAt, actor: null },
  ];
  if (plan.reassigned) {
    const r = plan.reassigned;
    events.push({ event: 'reassigned', at: r.at, actor: 'people.hr.admin.a', from: r.from, to: r.to, reason: 'manager_exited' });
  }
  if (plan.startedAt) events.push({ event: 'started', at: plan.startedAt, actor });
  if (state === 'submitted') events.push({ event: 'submitted', at: plan.submittedAt ?? '', actor });
  if (state === 'missed') events.push({ event: 'missed', at: window.closeAt, actor: null });
  if (plan.waived) events.push({ event: 'waived', at: plan.waived.at, actor: null, reason: plan.waived.reason });
  events.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const last = events.at(-1)?.at ?? cycle.openedAt;

  w.insert(
    'assignment',
    {
      id,
      cycle_id: cycle.id,
      window_id: window.id,
      programme_id: programmeId(cycle.programme),
      component_key: component.key,
      kind: component.kind,
      subject_person_id: subject.id,
      accountable_person_id: org.id(plan.accountable),
      actor_role: component.actor,
      state,
      due_at: window.dueAt,
      close_at: window.closeAt,
      submitted_at: state === 'submitted' ? (plan.submittedAt ?? null) : null,
      reassigned_count: plan.reassigned ? 1 : 0,
      created_at: cycle.openedAt,
      updated_at: last,
      version: events.length,
    },
    tier,
  );
  events.forEach((e, i) => {
    w.insert(
      'assignment_event',
      {
        id: seedId('assignment_event', id, i, e.event),
        assignment_id: id,
        subject_person_id: subject.id,
        event: e.event,
        from_person_id: e.from ? org.id(e.from) : null,
        to_person_id: e.to ? org.id(e.to) : null,
        actor_type: e.actor ? 'person' : 'system',
        actor_person_id: e.actor ? org.id(e.actor) : null,
        reason_code: e.reason ?? null,
        occurred_at: e.at,
      },
      tier,
    );
  });
  if (plan.waived) {
    w.insert(
      'waiver',
      {
        id: seedId('waiver', cycle.id, subject.spec.key, component.key),
        cycle_id: cycle.id,
        subject_person_id: subject.id,
        component_key: component.key,
        reason_code: plan.waived.reason,
        source: 'system',
        state: 'active',
        waived_at: plan.waived.at,
        created_at: plan.waived.at,
        updated_at: plan.waived.at,
      },
      tier,
    );
  }
  return id;
}
