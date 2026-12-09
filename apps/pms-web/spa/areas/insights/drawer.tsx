// The drawers of Insights: the people behind a figure (`?figure=`), and one person's figures (`?person=`). Both are views
// of the answer the page already holds, so they open at once and read nothing: no skeleton, no failure of their own.
// Counts, dates and statuses only.
import type { WsInsightsPerson } from '@pms/contracts/api';
import { Avatar, Button, Drawer, EmptyState, StatusChip, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate } from '../../format.ts';
import { INSIGHTS, type InsightsFigure } from './copy.ts';
import styles from './insights.module.css';
import { peopleBehind } from './model.ts';
import { STAGE_TONE } from './parts.tsx';

export interface FigureDrawerProps {
  figure: InsightsFigure | undefined;
  items: readonly WsInsightsPerson[];
  onOpenChange: (isOpen: boolean) => void;
}

/** What a person has in a figure, as a short phrase on the row's end: "3 goals", or their latest one-on-one. */
function whatOf(figure: InsightsFigure, item: WsInsightsPerson, count: number): string {
  if (figure === 'meetings_none') return item.lastOneOnOneOn === null ? INSIGHTS.drawer.noLast : INSIGHTS.drawer.lastOn(formatDate(item.lastOneOnOneOn, { dense: true }));
  if (figure.startsWith('review_')) return '';
  return INSIGHTS.drawer.unit[figure](count);
}

/** The people behind a figure, most records first. */
export function FigureDrawer({ figure, items, onOpenChange }: FigureDrawerProps): ReactNode {
  const people = figure === undefined ? [] : peopleBehind(items, figure);
  return (
    <Drawer
      title={figure === undefined ? INSIGHTS.title : INSIGHTS.drawer.titles[figure]}
      description={figure === undefined ? undefined : INSIGHTS.drawer.count(people.length)}
      isOpen={figure !== undefined}
      onOpenChange={onOpenChange}
      closeLabel={INSIGHTS.drawer.close}
      footer={<Button slot="close">{INSIGHTS.drawer.close}</Button>}
    >
      {figure === undefined ? null : people.length === 0 ? (
        <EmptyState title={INSIGHTS.drawer.none.title}>{INSIGHTS.drawer.none.body}</EmptyState>
      ) : (
        <ul className={styles.people}>
          {people.map(({ item, count }) => (
            <li key={item.person.id} className={styles.personRow}>
              <span className={styles.person}>
                <Avatar name={item.person.displayName} size="sm" />
                <span className={styles.words}>
                  <span className={styles.name}>{item.person.displayName}</span>
                  <span className={styles.muted}>{INSIGHTS.people.role(item.person.designation, item.person.department?.name ?? null) || INSIGHTS.people.noRole}</span>
                </span>
              </span>
              <span className={styles.what}>{whatOf(figure, item, count)}</span>
            </li>
          ))}
        </ul>
      )}
    </Drawer>
  );
}

export interface PersonDrawerProps {
  /** The id in the URL. */
  id: string | undefined;
  items: readonly WsInsightsPerson[];
  onOpenChange: (isOpen: boolean) => void;
}

/** One person's figures, from the row the table holds. */
export function PersonDrawer({ id, items, onOpenChange }: PersonDrawerProps): ReactNode {
  const item = id === undefined ? undefined : items.find((entry) => entry.person.id === id);
  return (
    <Drawer
      title={item === undefined ? INSIGHTS.person.title : item.person.displayName}
      description={item === undefined ? undefined : INSIGHTS.people.role(item.person.designation, item.person.department?.name ?? null) || INSIGHTS.people.noRole}
      isOpen={id !== undefined}
      onOpenChange={onOpenChange}
      closeLabel={INSIGHTS.drawer.close}
      footer={<Button slot="close">{INSIGHTS.drawer.close}</Button>}
    >
      {id === undefined ? null : item === undefined ? (
        <EmptyState title={INSIGHTS.drawer.none.title}>{INSIGHTS.person.missing}</EmptyState>
      ) : (
        <SummaryList
          items={[
            { term: INSIGHTS.person.goals, value: INSIGHTS.person.goalsValue(item.goals, item.goalsOnTrack, item.goalsAtRisk, item.goalsOffTrack) },
            { term: INSIGHTS.person.stale, value: String(item.goalsStale) },
            { term: INSIGHTS.person.approval, value: String(item.goalsAwaitingApproval) },
            { term: INSIGHTS.person.aligned, value: item.alignedPercent === null ? INSIGHTS.people.noValue : `${item.alignedPercent}%` },
            { term: INSIGHTS.person.targets, value: INSIGHTS.person.targetsValue(item.targets, item.targetsBehind, item.targetAchievement) },
            { term: INSIGHTS.person.oneOnOnes, value: String(item.oneOnOnesHeld) },
            { term: INSIGHTS.person.last, value: item.lastOneOnOneOn === null ? INSIGHTS.people.never : formatDate(item.lastOneOnOneOn) },
            { term: INSIGHTS.person.feedbackAbout, value: INSIGHTS.person.feedbackAboutValue(item.feedbackResponded, item.feedbackPending, item.feedbackReceived) },
            { term: INSIGHTS.person.feedbackGiven, value: String(item.feedbackGiven) },
            {
              term: INSIGHTS.person.review,
              value: item.reviewStage === null ? INSIGHTS.people.noReview : <StatusChip tone={STAGE_TONE[item.reviewStage]}>{INSIGHTS.reviews.stages[item.reviewStage]}</StatusChip>,
            },
          ]}
        />
      )}
    </Drawer>
  );
}
