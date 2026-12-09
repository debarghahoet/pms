// "Needs your attention": the page's first section (UX rule 1). The rows are given; this draws the list, the empty state
// with its one action, and "Show all" when there are more than fit above the figures.
import { Button, Card } from '@pms/ui';
import { type ReactNode, useId, useState } from 'react';
import { PageEmpty, Section } from '../../../../shared/layout.tsx';
import { HOME_PAGE } from '../../copy.ts';
import type { AttentionRow } from '../../route.ts';
import { NavButton } from '../NavButton.tsx';
import { AttentionItem } from './AttentionItem.tsx';
import styles from './attention.module.css';

const A = HOME_PAGE.attention;

/** How many rows show before "Show all": the figures below them stay on the first screen. */
export const ATTENTION_FIRST = 4;

export function AttentionSection({ rows }: { rows: readonly AttentionRow[] }): ReactNode {
  const [showAll, setShowAll] = useState(false);
  const listId = useId();
  const more = rows.length > ATTENTION_FIRST;
  return (
    <Section
      tour="home.list"
      title={A.title}
      note={A.note}
      {...(more
        ? {
            action: (
              <Button variant="quiet" aria-expanded={showAll} aria-controls={listId} onPress={() => setShowAll(!showAll)}>
                {showAll ? A.showFewer : A.showAll(rows.length)}
              </Button>
            ),
          }
        : {})}
    >
      {rows.length === 0 ? (
        <PageEmpty level={3} title={A.empty.title} reserveRows={4} action={<NavButton href="/goals?view=mine">{A.empty.action}</NavButton>}>
          {A.empty.body}
        </PageEmpty>
      ) : (
        <Card padding="sm" className="motion-rise">
          <ul id={listId} className={styles.rows} role="list">
            {(showAll ? rows : rows.slice(0, ATTENTION_FIRST)).map((row) => (
              <AttentionItem key={row.key} row={row} />
            ))}
          </ul>
        </Card>
      )}
    </Section>
  );
}
