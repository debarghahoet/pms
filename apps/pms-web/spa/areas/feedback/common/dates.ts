// Dates the area shows and compares: due dates are business dates (IST, no zone), so calendar arithmetic is exact.
import { formatDate, istDateOf, istToday } from '../../../format.ts';
import { FEEDBACK } from '../copy.ts';

const DAY_MS = 86_400_000;

/** A business date `days` from `date` (IST dates have no zone, so UTC arithmetic on the calendar date is exact). */
export const addDaysTo = (date: string, days: number): string => istDateOf(Date.parse(date) + days * DAY_MS);

/** A due date for a list: dense, and "No due date" for none. */
export const dueText = (dueOn: string | null): string => (dueOn === null ? FEEDBACK.table.noDue : formatDate(dueOn, { dense: true }));

export const isOverdue = (dueOn: string | null, today: string = istToday()): boolean => dueOn !== null && dueOn < today;
