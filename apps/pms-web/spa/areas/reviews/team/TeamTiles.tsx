// The three figures above the team table: self reviews in, assessments to write and assessments written. The middle one opens
// the list of what is left to write. When everyone shares one due date, the figure of the step that date is for says it, once, under
// its number: the table has no Due column then.
import { KpiStrip } from '@pms/ui';
import type { WsReviewState, WsReviewTeam } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { formatDate } from '../../../format.ts';
import { countTone } from '../../../shared/status/kpiTone.ts';
import { Kpi } from '../../_kit/Kpi.tsx';
import { REVIEWS } from '../copy.ts';
import { awaitsAssessment, isOverdue, reviewsHref, type ReviewsSearch, sharedDue } from '../model.ts';

const T = REVIEWS.team.tiles;

/**
 * The line under a figure for the date everyone shares: "Due Mon 14 Dec", or "Overdue since Mon 14 Dec" while a step of it is not done. It is
 * said at every stage, since with the column gone this is the one place the date is: the table showed it in each row at every stage too.
 */
export function sharedDueNote(items: WsReviewTeam['items'], state: WsReviewState, today: string): string {
  const { shared, due, done } = sharedDue(items, state);
  if (!shared || due === null) return '';
  const words = formatDate(due, { dense: true, today });
  return !done && isOverdue(due, today) ? REVIEWS.overdue(words) : REVIEWS.due(words);
}

/** Whether that line says "Overdue since": the count it sits under then takes the danger tone, as the same fact does everywhere else (ui-standards, Status colour). */
export function sharedOverdue(items: WsReviewTeam['items'], state: WsReviewState, today: string): boolean {
  const { shared, due, done } = sharedDue(items, state);
  return shared && due !== null && !done && isOverdue(due, today);
}

export function TeamTiles({ items, search, state, today }: { items: WsReviewTeam['items']; search: ReviewsSearch; state: WsReviewState; today: string }): ReactNode {
  const dueNote = sharedDueNote(items, state, today);
  const selfStage = state === 'self_review';
  const toWrite = items.filter((item) => awaitsAssessment(item, state)).length;
  const direct = items.filter((item) => item.direct);
  const selfIn = items.filter((item) => item.selfSubmitted).length;
  const written = direct.filter((item) => item.managerSubmitted).length;
  return (
    <KpiStrip>
      <Kpi label={T.selfIn} value={selfIn} unit={T.ofPeople(items.length)} tone={countTone('neutral', selfIn)} helper={selfStage ? dueNote : ''} />
      <Kpi
        label={T.toWrite}
        value={toWrite}
        unit={T.ofPeople(direct.length)}
        tone={countTone(sharedOverdue(items, state, today) && !selfStage ? 'overdue' : 'entry_due', toWrite)}
        helper={selfStage ? '' : dueNote}
        {...(toWrite === 0 ? {} : { href: reviewsHref({ ...search, tab: 'team' }, { show: 'todo' }), linkText: T.show })}
      />
      <Kpi label={T.written} value={written} unit={T.ofPeople(direct.length)} tone={countTone('neutral', written)} helper="" />
    </KpiStrip>
  );
}
