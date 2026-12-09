// "360 feedback": four counters for the period in one card, each a link to its list. What the person gave is hidden while
// an admin views as them (the server sends null), and the figure says so in words. One topic.
import type { WsHome } from '@pms/contracts/api';
import { Card, CountUp, Delta, Link } from '@pms/ui';
import type { ReactNode } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import text from '../text.module.css';
import styles from './cards.module.css';
import { SeeAll } from './parts.tsx';

const F = HOME_PAGE.feedback;

export interface FeedbackCardProps {
  data: WsHome['feedback'];
  period: WsHome['period']['key'];
  isManager: boolean;
}

interface Fact {
  key: string;
  label: string;
  value: number | null;
  href: string;
  helper: ReactNode;
}

export function FeedbackCard({ data: feedback, period, isManager }: FeedbackCardProps): ReactNode {
  const vs = HOME_PAGE.period.vs[period];
  const facts: readonly Fact[] = [
    {
      key: 'requested',
      label: F.requested,
      value: feedback.requested,
      // a manager's requests are mostly about their reports (the Requested tab, which only they have); anyone else's are about themself
      href: isManager ? '/feedback?tab=requested' : '/feedback?tab=about',
      helper: <Delta value={feedback.requested - feedback.previousRequested} goodDirection="none" period={vs} />,
    },
    { key: 'toGive', label: F.toGive, value: feedback.toGive, href: '/feedback?tab=give', helper: F.waiting },
    {
      key: 'received',
      label: F.received,
      value: feedback.received,
      href: '/feedback?tab=about',
      helper: <Delta value={feedback.received - feedback.previousReceived} goodDirection="none" period={vs} />,
    },
    {
      key: 'given',
      label: F.given,
      value: feedback.given,
      href: '/feedback?tab=given',
      helper:
        feedback.given === null || feedback.previousGiven === null ? F.hidden : <Delta value={feedback.given - feedback.previousGiven} goodDirection="none" period={vs} />,
    },
  ];
  return (
    <Card as="section" className="motion-rise" heading={F.title} description={F.note} actions={<SeeAll href="/feedback" label={F.all}>{HOME_PAGE.seeAll}</SeeAll>}>
      <ul className={styles.facts4} role="list">
        {facts.map((fact) => (
          <li key={fact.key} className={styles.fact}>
            <span className={styles.factNumber}>{fact.value === null ? HOME_PAGE.noValue : <CountUp value={fact.value} />}</span>
            <Link variant="standalone" href={fact.href} aria-label={HOME_PAGE.linkName(fact.label, String(fact.value ?? HOME_PAGE.noValue))}>
              {fact.label}
            </Link>
            <span className={text.meta}>{fact.helper}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
