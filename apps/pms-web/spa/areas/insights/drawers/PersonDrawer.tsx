// One person's figures (`?person=`), from the row the table holds. Counts, dates and statuses only.
import type { WsInsightsPerson } from '@pms/contracts/api';
import { EmptyState, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate } from '../../../format.ts';
import { roleLine } from '../components/people/role.ts';
import { INSIGHTS } from '../copy.ts';
import { shareOrOutOf } from '../format.ts';
import { DrawerShell } from './DrawerShell.tsx';
import { StateChip } from '../../../shared/status/StateChip.tsx';

export interface PersonDrawerProps {
  /** The id in the URL. */
  id: string | undefined;
  items: readonly WsInsightsPerson[];
  onOpenChange: (isOpen: boolean) => void;
}

/** What the drawer lists for a person, term by term. */
function figuresOf(item: WsInsightsPerson): { term: string; value: ReactNode }[] {
  const text = INSIGHTS.person;
  return [
    { term: text.goals, value: text.goalsValue(item.goals, item.goalsOnTrack, item.goalsAtRisk, item.goalsOffTrack) },
    { term: text.stale, value: String(item.goalsStale) },
    { term: text.approval, value: String(item.goalsAwaitingApproval) },
    { term: text.aligned, value: item.alignedPercent === null ? INSIGHTS.people.noValue : shareOrOutOf(item.alignedPercent, item.goals) },
    { term: text.targets, value: text.targetsValue(item.targets, item.targetsBehind, item.targetAchievement) },
    { term: text.oneOnOnes, value: String(item.oneOnOnesHeld) },
    { term: text.last, value: item.lastOneOnOneOn === null ? INSIGHTS.people.never : formatDate(item.lastOneOnOneOn) },
    { term: text.feedbackAbout, value: text.feedbackAboutValue(item.feedbackResponded, item.feedbackPending, item.feedbackReceived) },
    { term: text.feedbackGiven, value: String(item.feedbackGiven) },
    {
      term: text.review,
      value: item.reviewStage === null ? INSIGHTS.people.noReview : <StateChip kind="personReview" state={item.reviewStage}>{INSIGHTS.reviews.stages[item.reviewStage]}</StateChip>,
    },
  ];
}

export function PersonDrawer({ id, items, onOpenChange }: PersonDrawerProps): ReactNode {
  const item = id === undefined ? undefined : items.find((entry) => entry.person.id === id);
  return (
    <DrawerShell
      title={item === undefined ? INSIGHTS.person.title : item.person.displayName}
      description={item === undefined ? undefined : roleLine(item.person)}
      isOpen={id !== undefined}
      onOpenChange={onOpenChange}
    >
      {id === undefined ? null : item === undefined ? (
        <EmptyState title={INSIGHTS.person.missing} placeholder={{ kind: 'rows' }} />
      ) : (
        <SummaryList items={figuresOf(item)} />
      )}
    </DrawerShell>
  );
}
