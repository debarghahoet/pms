// The person page's four small cards: 1:1s, check-ins, reviews and feedback. Each is a few facts, a label over its figure or date, in rows of
// 44; the 1:1s card adds the signed-in person's own meetings with them, each a link to the meeting. Metadata only: counts, dates, stages and
// grades. Never the words of a note, an action item, a check-in, a review or an answer, and never who gave feedback.
import type { WsTeamPerson } from '@pms/contracts/api';
import { Card, EmptyCard, Link, cx } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatDate, formatCount } from '../../../format.ts';
import { StateChip } from '../../../shared/status/StateChip.tsx';
import { PERSON } from '../copy.ts';
import { whenText } from '../model.ts';
import styles from '../components/team.module.css';

const NONE = '—';

/** A fact: a label and its value on one line. */
function Fact({ term, children }: { term: string; children: ReactNode }): ReactNode {
  return (
    <div className={styles.fact}>
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function OneOnOnesCard({ data }: { data: WsTeamPerson }): ReactNode {
  const c = PERSON.cards.oneOnOnes;
  const { oneOnOnes, today } = data;
  // nothing to say beyond "none": one muted line and no row of zeros under it (the figure above says how many were held)
  const bare = oneOnOnes.meetings.length === 0 && oneOnOnes.lastOn === null && oneOnOnes.openActions === 0 && oneOnOnes.overdueActions === 0;
  // an empty card is one muted line, centred in the card (the kit's empty card), not a note at the top
  if (bare) return <EmptyCard className="motion-rise" icon="calendar" heading={c.title} message={c.empty} />;
  return (
    <Card as="section" fixed className="motion-rise" padding="sm" icon="calendar" heading={c.title} more={{ label: c.more, items: [{ id: 'open', label: c.open, href: '/one-on-ones' }] }}>
      <div className={styles.stack}>
        {oneOnOnes.meetings.length === 0 ? null : (
          <ul className={styles.lines} aria-label={c.caption}>
            {oneOnOnes.meetings.map((m) => (
              <li key={m.id} className={styles.line}>
                <Link variant="standalone" href={`/one-on-ones/meetings/${m.id}`} className={cx(styles.lineLink)}>
                  {whenText(m.scheduledOn, today)}
                </Link>
                <StateChip kind="meeting" state={m.state}>
                  {m.state === 'completed' ? c.completed : c.scheduled}
                </StateChip>
              </li>
            ))}
          </ul>
        )}
        <dl className={styles.facts}>
          <Fact term={c.lastHeld}>{oneOnOnes.lastOn === null ? NONE : formatDate(oneOnOnes.lastOn, { dense: true, today })}</Fact>
          <Fact term={c.openActions}>{formatCount(oneOnOnes.openActions)}</Fact>
          <Fact term={c.overdueActions}>{formatCount(oneOnOnes.overdueActions)}</Fact>
        </dl>
      </div>
    </Card>
  );
}

export function CheckinsCard({ data }: { data: WsTeamPerson }): ReactNode {
  const c = PERSON.cards.checkins;
  const { checkins, today } = data;
  const nothing = checkins.lastOn === null && checkins.nextDueOn === null;
  if (nothing) return <EmptyCard className="motion-rise" icon="tasks" heading={c.title} message={c.empty} />;
  return (
    <Card as="section" fixed className="motion-rise" padding="sm" icon="tasks" heading={c.title} more={{ label: c.more, items: [{ id: 'open', label: c.open, href: '/tasks' }] }}>
      <dl className={styles.facts}>
        <Fact term={c.last}>{checkins.lastOn === null ? c.none : formatDate(checkins.lastOn, { dense: true, today })}</Fact>
        <Fact term={c.next}>{checkins.nextDueOn === null ? c.noneDue : formatDate(checkins.nextDueOn, { dense: true, today })}</Fact>
        <Fact term={c.overdue}>{formatCount(checkins.overdue)}</Fact>
      </dl>
    </Card>
  );
}

export function ReviewsCard({ data }: { data: WsTeamPerson }): ReactNode {
  const c = PERSON.cards.reviews;
  const { review, grades } = data;
  if (review === null && grades.length === 0) return <EmptyCard className="motion-rise" icon="clipboard" heading={c.title} message={c.empty} />;
  return (
    <Card as="section" fixed className="motion-rise" padding="sm" icon="clipboard" heading={c.title} more={{ label: c.more, items: [{ id: 'open', label: c.open, href: '/reviews?tab=team' }] }}>
      <div className={styles.stack}>
        {review === null ? (
          <p className={styles.note}>{c.noCycle}</p>
        ) : (
          <dl className={styles.facts}>
            <Fact term={review.cycleName}>
              <StateChip kind="personReview" state={review.stage}>{PERSON.stage[review.stage]}</StateChip>
            </Fact>
          </dl>
        )}
        {grades.length === 0 ? (
          <p className={styles.note}>{c.noGrades}</p>
        ) : (
          <div className={styles.stack}>
            <p className={styles.note}>{c.grades}</p>
            <ul className={styles.lines} aria-label={c.grades}>
              {grades.map((g) => (
                <li key={`${g.cycleName}:${g.grade.key}`} className={styles.line}>
                  <span className={styles.lineName} title={g.cycleName}>{g.cycleName}</span>
                  <StateChip kind="grade" state={g.grade.tier ?? 'middle'}>
                    {g.grade.label}
                  </StateChip>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}

export function FeedbackCard({ data }: { data: WsTeamPerson }): ReactNode {
  const c = PERSON.cards.feedback;
  const { feedback } = data;
  return (
    <Card as="section" fixed className="motion-rise" padding="sm" icon="message" heading={c.title} more={{ label: c.more, items: [{ id: 'open', label: c.open, href: '/feedback' }] }}>
      <div className={styles.stack}>
        <dl className={styles.facts}>
          <Fact term={c.requested}>{formatCount(feedback.requested)}</Fact>
          <Fact term={c.given}>{formatCount(feedback.given)}</Fact>
        </dl>
        <p className={styles.note}>{c.note}</p>
      </div>
    </Card>
  );
}
