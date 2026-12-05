// My tasks (API-007; 09 SCR-02), the proof of concept's slice: the check-ins the person holds and the check-ins
// they must acknowledge. One read batch, metadata only (no content key, no audit: 06 §7.1 metadata isn't audited).
// The other sources 08 §7.3 lists (approvals, feedback invitations, hand-off grants, data-quality tasks) and the
// rest of 09 §3.4 are WI-LL-19's.
import type { MyTasks, Task } from '@pms/contracts/api';
import { readBatch } from '@pms/platform/db';
import { AppError } from '@pms/platform/errors';
import type { Budget } from '@pms/platform/quota';
import { type IsoInstant, istDate } from '@pms/platform/time';
import { type AckTaskRow, ackTasksRead, type CheckinTaskRow, checkinTasksRead, rowsOf, TASK_LIMIT } from './dal/tasks.ts';

/** What the read needs of the request: no content keys and no audit origin. */
export interface TaskContext {
  readonly db: D1Database;
  readonly budget: Budget;
  readonly now: IsoInstant;
  readonly actor: { readonly personId: string };
}

function title(t: string | null): string {
  if (t === null) throw new AppError('INTERNAL', { reason: 'task_programme_title' });
  return t;
}

function holdTask(x: CheckinTaskRow): Task {
  const onBehalfOf = x.on_behalf_of_id === null || x.on_behalf_of_name === null ? null : { id: x.on_behalf_of_id, displayName: x.on_behalf_of_name };
  return {
    kind: 'hold_checkin',
    state: x.record_id === null ? 'pending' : 'in_progress',
    assignmentId: x.assignment_id,
    recordId: x.record_id,
    programme: { id: x.programme_id, title: title(x.programme_title) },
    cycle: { id: x.cycle_id, periodKey: x.period_key },
    subject: { id: x.subject_person_id, displayName: x.subject_name },
    onBehalfOf,
    dueOn: istDate(x.due_at),
    closesOn: istDate(x.close_at),
  };
}

function ackTask(x: AckTaskRow): Task {
  if (x.ack_due_on === null) throw new AppError('INTERNAL', { reason: 'task_ack_due_missing' });
  return { kind: 'acknowledge_checkin', recordId: x.id, programme: { id: x.programme_id, title: title(x.programme_title) }, recordOn: x.record_on, dueOn: x.ack_due_on };
}

/** SCR-02 sorts overdue first: the earliest due date first, then by programme and the task's own order. */
function byDue(a: Task, b: Task): number {
  if (a.dueOn !== b.dueOn) return a.dueOn < b.dueOn ? -1 : 1;
  if (a.programme.title !== b.programme.title) return a.programme.title < b.programme.title ? -1 : 1;
  if (a.kind !== b.kind) return a.kind === 'hold_checkin' ? -1 : 1;
  return 0;
}

/** API-007: the person's tasks, earliest due first (stable within a due date), the first `TASK_LIMIT` of them. */
export async function myTasks(ctx: TaskContext): Promise<MyTasks> {
  const me = ctx.actor.personId;
  const [checkins, acks] = await readBatch(ctx.db, [checkinTasksRead(ctx.db, { me, now: ctx.now, today: istDate(ctx.now) }), ackTasksRead(ctx.db, me)], ctx.budget);
  const tasks = [...rowsOf<CheckinTaskRow>(checkins).map(holdTask), ...rowsOf<AckTaskRow>(acks).map(ackTask)].sort(byDue);
  return { tasks: tasks.slice(0, TASK_LIMIT) };
}
