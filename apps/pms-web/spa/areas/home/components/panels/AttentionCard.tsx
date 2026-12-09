// "Needs your attention": the page's list of what is due, most urgent first (UX rule 1). Each row is one link; the list scrolls
// inside its card, and the card is the chart row's height whether it holds one row or twelve. Empty, it says so, centred.
import { Button, Card, EmptyState } from '@pms/ui';
import { type ReactNode, useId, useState } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import type { AttentionRow } from '../../route.ts';
import { NavButton } from '../NavButton.tsx';
import { AttentionItem } from '../attention/AttentionItem.tsx';
import attention from '../attention/attention.module.css';

const A = HOME_PAGE.attention;

/** How many rows the card shows before "View all": five, so a list that fits never scrolls. */
export const ATTENTION_FIRST = 5;

export function AttentionCard({ rows }: { rows: readonly AttentionRow[] }): ReactNode {
  const listId = useId();
  const [all, setAll] = useState(false);
  const more = rows.length > ATTENTION_FIRST;
  return (
    <Card
      as="section"
      fixed
      className="motion-rise"
      padding="sm"
      icon="tasks"
      heading={A.title}
      {...(more
        ? {
            footer: (
              <Button variant="quiet" size="sm" aria-expanded={all} aria-controls={listId} onPress={() => setAll(!all)}>
                {all ? A.showFewer : A.viewAll(rows.length)}
              </Button>
            ),
          }
        : {})}
      more={{
        label: A.more,
        items: [
          { id: 'goals', label: A.open.goals, href: '/goals?view=mine' },
          { id: 'reviews', label: A.open.reviews, href: '/reviews' },
          { id: 'one', label: A.open.oneOnOnes, href: '/one-on-ones' },
        ],
      }}
    >
      <div data-tour="home.list" className={attention.list}>
        {rows.length === 0 ? (
          <EmptyState size="compact" title={A.empty.title} action={<NavButton href="/goals?view=mine">{A.empty.action}</NavButton>}>
            {A.empty.body}
          </EmptyState>
        ) : (
          <ul id={listId} className={attention.rows} role="list">
            {(all ? rows : rows.slice(0, ATTENTION_FIRST)).map((row) => (
              <AttentionItem key={row.key} row={row} />
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
