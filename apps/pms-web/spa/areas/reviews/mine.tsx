// My reviews: the person's own reviews, newest first, with what they have to do on each at the top. The header's one
// primary action is the next thing to do, and with nothing to do there is none.
import type { WsReviewMine, WsReviewMineItem, WsReviewTeam } from '@pms/contracts/api';
import { Button, Card, StatusChip } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import { type CSSProperties, type ReactNode } from 'react';
import { formatDate, formatDateTime, istToday } from '../../format.ts';
import { CardGrid, PageEmpty, PageError, Section } from '../../shared/layout.tsx';
import { REVIEWS } from './copy.ts';
import { needsYou, reviewHref, reviewsHref, type ReviewsTab } from './model.ts';
import { DueText, GradeChip, MineTiles, ReviewsFrame, StageChip } from './parts.tsx';
import styles from './reviews.module.css';

function ReviewCard({ item, today }: { item: WsReviewMineItem; today: string }): ReactNode {
  const note =
    item.next === 'write_self'
      ? REVIEWS.mine.nextNote.write_self(item.selfDueOn === null ? REVIEWS.noDue.toLowerCase() : formatDate(item.selfDueOn, { dense: true, today }))
      : item.next === 'wait'
        ? REVIEWS.mine.nextNote.wait[item.cycle.state]
        : REVIEWS.mine.nextNote[item.next];
  return (
    <Card
      variant="interactive"
      headingLevel={3}
      heading={item.cycle.name}
      href={reviewHref(item.id)}
      description={REVIEWS.period(formatDate(item.cycle.periodFrom, { dense: true, today }), formatDate(item.cycle.periodTo, { dense: true, today }))}
      className="motion-press"
    >
      <div className={styles.cardBody}>
        <div className={styles.chips}>
          <StageChip state={item.cycle.state} />
          {needsYou(item) ? <StatusChip tone="warning">{REVIEWS.mine.next[item.next]}</StatusChip> : null}
          {item.finalGrade === null ? null : <GradeChip label={item.finalGrade.label} />}
        </div>
        <p className={styles.note}>{note}</p>
        {item.next === 'write_self' ? <DueText due={item.selfDueOn} today={today} /> : null}
        {item.selfSubmittedAt !== null && item.next !== 'write_self' ? <p className={styles.muted}>{REVIEWS.mine.selfSubmitted(formatDateTime(item.selfSubmittedAt))}</p> : null}
      </div>
    </Card>
  );
}

export interface MineTabProps {
  data: WsReviewMine;
  outOfDate: boolean;
  tabs: readonly ReviewsTab[];
  admin: boolean;
  /** The manager's team, for the figure of assessments left: null when unread, undefined for someone who manages nobody. */
  team: WsReviewTeam | null | undefined;
}

export function MineTab({ data, outOfDate, tabs, admin, team }: MineTabProps): ReactNode {
  const router = useRouter();
  const today = istToday();
  // what needs the person first, then the rest in the order the API gave them (newest first)
  const items = [...data.items].sort((a, b) => Number(needsYou(b)) - Number(needsYou(a)));
  const first = items.find(needsYou);
  const go = (to: string): void => void router.navigate({ href: to });

  const action = first ? (
    <Button variant="primary" data-tour="reviews.primary" onPress={() => go(reviewHref(first.id))}>
      {first.next === 'write_self' ? REVIEWS.mine.writeSelf : REVIEWS.mine.readResult}
    </Button>
  ) : null;

  return (
    <ReviewsFrame tabs={tabs} current="mine" actions={action}>
      {outOfDate ? <PageError variant="warning" /> : null}
      <MineTiles items={items} team={team} today={today} />
      {items.length === 0 ? (
        <PageEmpty
          title={REVIEWS.mine.empty.title}
          action={
            admin ? (
              <Button variant="primary" data-tour="reviews.primary" onPress={() => go(reviewsHref({}, { tab: 'cycles', new: '1' }))}>
                {REVIEWS.mine.empty.action}
              </Button>
            ) : null
          }
        >
          {admin ? REVIEWS.mine.empty.admin : REVIEWS.mine.empty.body}
        </PageEmpty>
      ) : (
        <Section title={REVIEWS.mine.heading} note={REVIEWS.mine.note} tour="reviews.list">
          <CardGrid columns={2} as="list">
            {items.map((item, index) => (
              <li key={item.id} className="motion-rise" style={{ '--index': index } as CSSProperties}>
                <ReviewCard item={item} today={today} />
              </li>
            ))}
          </CardGrid>
        </Section>
      )}
    </ReviewsFrame>
  );
}
