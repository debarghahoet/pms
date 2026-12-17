// My reviews: the person's own reviews, newest first, with what they have to do on each at the top. The header's one
// primary action is the next thing to do, and with nothing to do there is none.
import { Button } from '@pms/ui';
import type { ReactNode } from 'react';
import { istToday } from '../../../format.ts';
import { CardGrid, PageEmpty, PageError, Section } from '../../../shared/layout.tsx';
import { ReviewsFrame } from '../components/ReviewsFrame.tsx';
import { useGo } from '../components/useGo.ts';
import { REVIEWS } from '../copy.ts';
import { needsYou, reviewHref, reviewsHref } from '../model.ts';
import { useReviewsTab } from '../useReviewsTab.ts';
import { MineTiles } from './MineTiles.tsx';
import { ReviewCard } from './ReviewCard.tsx';

export function MineTab(): ReactNode {
  const { loaded, tabs, admin } = useReviewsTab('mine');
  const go = useGo();
  const today = istToday();
  // what needs the person first, then the rest in the order the API gave them (newest first)
  const items = [...loaded.data.items].sort((a, b) => Number(needsYou(b)) - Number(needsYou(a)));
  const first = items.find(needsYou);

  const action = first ? (
    <Button variant="primary" data-tour="reviews.primary" onPress={() => go(reviewHref(first.id))}>
      {first.next === 'write_self' ? REVIEWS.mine.writeSelf : REVIEWS.mine.readResult}
    </Button>
  ) : null;

  return (
    <ReviewsFrame tabs={tabs} current="mine" actions={action}>
      {loaded.outOfDate ? <PageError variant="warning" /> : null}
      {items.length === 0 ? (
        <PageEmpty
          title={admin ? REVIEWS.mine.empty.admin : REVIEWS.mine.empty.title}
          placeholder={{ kind: 'rows' }}
          action={
            admin ? (
              <Button variant="quiet" data-tour="reviews.primary" onPress={() => go(reviewsHref({}, { tab: 'cycles', new: '1' }))}>
                {REVIEWS.mine.empty.action}
              </Button>
            ) : null
          }
        />
      ) : (
        <Section title={REVIEWS.mine.heading} tour="reviews.list">
          <CardGrid columns={2} as="list">
            {items.map((item) => (
              <li key={item.id}>
                <ReviewCard item={item} today={today} />
              </li>
            ))}
          </CardGrid>
        </Section>
      )}
      {/* the figures come after the cards, which are the screen's job (ui-standards 5.8) */}
      <MineTiles items={items} team={loaded.team} today={today} />
    </ReviewsFrame>
  );
}
