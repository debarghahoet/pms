// "Needs your attention": the page's list of what is due, most urgent first (UX rule 1). Each row is one link; the list scrolls
// inside its card, and the card is the chart row's height whether it holds one row or twelve. Empty, it says so, centred.
import { Button, Card } from '@pms/ui';
import { type ReactNode, useId, useState } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import type { AttentionRow } from '../../route.ts';
import { HomeEmptyCard } from '../HomeEmptyCard.tsx';
import { AttentionItem } from '../attention/AttentionItem.tsx';
import attention from '../attention/attention.module.css';
import text from '../text.module.css';

const A = HOME_PAGE.attention;

/** How many rows the card shows before "View all": five, so a list that fits never scrolls. */
export const ATTENTION_FIRST = 5;

/** `current` is false for a quarter that is not the running one: the list is still today's, and its title says so. */
export function AttentionCard({ rows, current = true, viewing = false }: { rows: readonly AttentionRow[]; current?: boolean; viewing?: boolean }): ReactNode {
  const title = current ? A.title : A.titleToday;
  const listId = useId();
  const [all, setAll] = useState(false);
  const more = rows.length > ATTENTION_FIRST;
  if (rows.length === 0) {
    return <HomeEmptyCard icon="tasks" kind="rows" heading={title} message={viewing ? `${A.empty} ${A.checkinsHidden}` : A.empty} />;
  }
  return (
    <Card
      as="section"
      fixed
      padding="sm"
      icon="tasks"
      heading={title}
      {...(more || viewing
        ? {
            footer: (
              <>
                {more ? (
                  <Button variant="quiet" size="sm" aria-expanded={all} aria-controls={listId} onPress={() => setAll(!all)}>
                    {all ? A.showFewer : A.viewAll(rows.length)}
                  </Button>
                ) : null}
                {viewing ? <p className={text.meta}>{A.checkinsHidden}</p> : null}
              </>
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

          <ul id={listId} className={attention.rows} role="list">
            {(all ? rows : rows.slice(0, ATTENTION_FIRST)).map((row) => (
              <AttentionItem key={row.key} row={row} />
            ))}
          </ul>
      </div>
    </Card>
  );
}
