// "Workspace set-up" (admins): how far the workspace is set up, each count a link to where it is managed, in one row of
// facts. One topic.
import type { WsHome } from '@pms/contracts/api';
import { Card } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatCount } from '../../../../format.ts';
import { HOME_PAGE } from '../../copy.ts';
import text from '../text.module.css';
import styles from './cards.module.css';
import { FactLink } from './parts.tsx';

const S = HOME_PAGE.setup;

export function SetupCard({ data: setup, alone = false }: { data: NonNullable<WsHome['setup']>; alone?: boolean }): ReactNode {
  const cycle = setup.reviewCycleActive ? S.cycleActive : setup.reviewCycleStarted ? S.cycleStarted : S.cycleNone;
  const facts: readonly { term: string; value: ReactNode; href: string | null; text: string }[] = [
    { term: S.people, value: formatCount(setup.people), href: '/people?view=admin', text: formatCount(setup.people) },
    { term: S.departments, value: formatCount(setup.departments), href: '/people?view=departments', text: formatCount(setup.departments) },
    { term: S.companyGoals, value: formatCount(setup.companyGoals), href: '/goals?view=company', text: formatCount(setup.companyGoals) },
    { term: S.cycle, value: cycle, href: '/reviews?tab=cycles', text: cycle },
    { term: S.invitations, value: setup.canInvite ? S.canInvite : S.cannotInvite, href: null, text: '' },
  ];
  return (
    <Card as="section" fixed={!alone} className="motion-rise" icon="settings" heading={S.title} more={{ label: S.more, items: [{ id: 'open', label: S.managePeople, href: '/people?view=admin' }] }}>
      {/* ADOPT: SummaryRow (these label-over-value columns are the pattern; their figures take countTone there) */}
      <ul className={styles.setupFacts} role="list">
        {facts.map((fact) => (
          <li key={fact.term} className={styles.fact}>
            <span className={text.meta}>{fact.term}</span>
            <span className={text.title}>{fact.href === null ? fact.value : <FactLink term={fact.term} href={fact.href}>{fact.text}</FactLink>}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
