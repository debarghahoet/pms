// The people behind a figure (`?figure=`), most records first. Counts, dates and statuses only.
import type { WsInsightsPerson } from '@pms/contracts/api';
import { EmptyState } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate } from '../../../format.ts';
import { PersonCell } from '../components/people/PersonCell.tsx';
import { INSIGHTS, type InsightsFigure } from '../copy.ts';
import { peopleBehind } from '../figures.ts';
import styles from './drawers.module.css';
import { DrawerShell } from './DrawerShell.tsx';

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

export function FigureDrawer({ figure, items, onOpenChange }: FigureDrawerProps): ReactNode {
  const people = figure === undefined ? [] : peopleBehind(items, figure);
  return (
    <DrawerShell
      title={figure === undefined ? INSIGHTS.title : INSIGHTS.drawer.titles[figure]}
      description={figure === undefined ? undefined : INSIGHTS.drawer.count(people.length)}
      isOpen={figure !== undefined}
      onOpenChange={onOpenChange}
    >
      {figure === undefined ? null : people.length === 0 ? (
        <EmptyState title={INSIGHTS.drawer.none.title}>{INSIGHTS.drawer.none.body}</EmptyState>
      ) : (
        <ul className={styles.people}>
          {people.map(({ item, count }) => (
            <li key={item.person.id} className={styles.personRow}>
              <PersonCell person={item.person} />
              <span className={styles.what}>{whatOf(figure, item, count)}</span>
            </li>
          ))}
        </ul>
      )}
    </DrawerShell>
  );
}
