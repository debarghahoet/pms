// My tasks (API-007; 08 §7.3, §3.15; 09 SCR-02, §3.4): what the person must do, as metadata only (SCR-02's "Visible
// to: none"). 08 names the endpoint and its sources but not `Task`, so its fields are proposals taken from SCR-02:
// the task's verb and object, the programme, the due badge, "for Meera" on a delegate's task, the month SCR-02
// groups by, and the ids the task opens with. Two kinds so far, for the proof of concept; §3.4's others (approvals,
// feedback invitations, hand-off notes, data-quality tasks and the rest) join as their items are built.
import { z } from 'zod';
import { PeriodKey } from './cycles.ts';
import { BusinessDate, type Endpoint, Id } from './http.ts';
import { PersonRef, ProgrammeRef } from './refs.ts';

/** 09 §3.4's task types, by verb and object. */
export const TASK_KINDS = ['hold_checkin', 'acknowledge_checkin'] as const;

/**
 * "Hold the check-in with [person]": a check-in assignment in a window open now (B-03), for its primary manager, or
 * for their delegate while one runs it (AZ-65; then for the delegate only). `pending`: API-012 starts it from
 * `assignmentId`. `in_progress`: the person's own draft, `recordId`, which API-014 opens (API-012 refuses it).
 */
export const HoldCheckinTask = z
  .strictObject({
    kind: z.literal('hold_checkin'),
    state: z.enum(['pending', 'in_progress']),
    assignmentId: Id,
    recordId: Id.nullable(),
    programme: ProgrammeRef,
    /** The cycle and its month, for SCR-02's grouping ("Tech check-ins · December 2026"). */
    cycle: z.strictObject({ id: Id, periodKey: PeriodKey }),
    subject: PersonRef,
    /** The manager a delegate runs it for ("for Meera"); null on one's own (AZ-68). */
    onBehalfOf: PersonRef.nullable(),
    /** The window's due date (IST). Overdue after it. */
    dueOn: BusinessDate,
    /** The last day it can still be submitted: the end of the grace period (BR-30; SCR-04 "until Sat 5 Dec"). */
    closesOn: BusinessDate,
  })
  .refine((t) => (t.state === 'in_progress') === (t.recordId !== null), { message: 'a draft in progress, and only then, has its record', path: ['recordId'] });

/** "Acknowledge your check-in" (D88): a shared version awaiting its subject. API-014 opens it (SCR-05). */
export const AcknowledgeCheckinTask = z.strictObject({
  kind: z.literal('acknowledge_checkin'),
  recordId: Id,
  programme: ProgrammeRef,
  /** The conversation's date ("your check-in of Wed 24 Feb"). */
  recordOn: BusinessDate,
  /** `ack_due_on`. Acknowledging stays possible after it (D88). */
  dueOn: BusinessDate,
});

export const Task = z.discriminatedUnion('kind', [HoldCheckinTask, AcknowledgeCheckinTask]);
export type Task = z.infer<typeof Task>;

/**
 * API-007's answer: the tasks, earliest due first. 08 says `Task[]`; the object leaves room for what SCR-02 adds
 * later without a breaking change, such as the empty state's next opening date and the grouped card's counts.
 */
export const MyTasks = z.strictObject({ tasks: z.array(Task).max(500) });
export type MyTasks = z.infer<typeof MyTasks>;

export const TASK_ENDPOINTS = {
  'API-007': { id: 'API-007', method: 'GET', path: '/api/v1/me/tasks', response: MyTasks },
} as const satisfies Record<string, Endpoint>;
