// "Needs your attention" for the team: what is late or waiting on a person, most to look at first. Each row is one link, to the person; the
// list scrolls inside its card, and the card is the row's height whether it holds one row or twelve. Empty, it says so, centred.
import { Button, Card, EmptyCard } from '@pms/ui';
import { type ReactNode, useId, useState } from 'react';
import { TEAM } from '../copy.ts';
import type { AttentionRow } from '../route.ts';
import { AttentionItem } from './AttentionItem.tsx';
import attention from './attention.module.css';

const A = TEAM.attention;

/** How many rows the card shows before "View all": five, so a list that fits never scrolls. */
export const ATTENTION_FIRST = 5;

/** `current` is false for a quarter that is not the running one: the list is still today's, and its title says so. */
export function AttentionCard({ rows, current = true }: { rows: readonly AttentionRow[]; current?: boolean }): ReactNode {
  const title = current ? A.title : A.titleToday;
  const listId = useId();
  const [all, setAll] = useState(false);
  const more = rows.length > ATTENTION_FIRST;
  if (rows.length === 0) return <EmptyCard kind="rows" icon="tasks" heading={title} message={A.empty} />;
  return (
    <Card
      as="section"
      fixed
      padding="sm"
      icon="tasks"
      heading={title}
      {...(more
        ? {
            footer: (
              <Button variant="quiet" size="sm" aria-expanded={all} aria-controls={listId} onPress={() => setAll(!all)}>
                {all ? A.showFewer : A.viewAll(rows.length)}
              </Button>
            ),
          }
        : {})}
    >
      <div className={attention.list}>
        <ul id={listId} className={attention.rows} role="list">
          {(all ? rows : rows.slice(0, ATTENTION_FIRST)).map((row) => (
            <AttentionItem key={row.key} row={row} />
          ))}
        </ul>
      </div>
    </Card>
  );
}
