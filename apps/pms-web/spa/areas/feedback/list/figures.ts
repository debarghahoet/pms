// The page's figures, counted from the lists it already read: what is owed, what is late, what is waiting to be read.
import type { WsFeedbackOverview } from '@pms/contracts/api';
import { istToday } from '../../../format.ts';
import { addDaysTo, isOverdue } from '../common/dates.ts';
import type { FeedbackTab } from '../common/search.ts';

export interface Figures {
  toGive: number;
  dueSoon: number;
  overdue: number;
  aboutReleased: number;
  inProgress: number;
  responsesIn: number;
  /** How many reviewers the open requests asked, for the share that has answered. */
  invitedIn: number;
  counts: Record<FeedbackTab, number>;
}

export function figuresOf(overview: WsFeedbackOverview, today: string = istToday()): Figures {
  const owed = overview.toGive.filter((row) => row.state === 'pending' && row.requestState === 'open');
  const week = addDaysTo(today, 7);
  const open = overview.requested.filter((row) => row.kind === 'request' && row.state !== 'released');
  return {
    toGive: owed.length,
    dueSoon: owed.filter((row) => row.dueOn !== null && row.dueOn >= today && row.dueOn <= week).length,
    overdue: owed.filter((row) => isOverdue(row.dueOn, today)).length,
    aboutReleased: overview.aboutMe.filter((row) => row.state === 'released').length,
    inProgress: open.length,
    responsesIn: open.reduce((total, row) => total + row.submitted, 0),
    invitedIn: open.reduce((total, row) => total + row.invited, 0),
    counts: { give: owed.length, about: overview.aboutMe.length, requested: overview.requested.length, given: overview.given.length },
  };
}
