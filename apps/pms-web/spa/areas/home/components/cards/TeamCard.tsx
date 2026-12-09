// "Your team" (managers): the counts that need a manager, each a link, and a compact table of the reports to look at
// first, with a link to Insights for everyone else. One topic.
import type { WsHome } from '@pms/contracts/api';
import { Card, DataTable } from '@pms/ui';
import type { ReactNode } from 'react';
import { formatCount } from '../../../../format.ts';
import { HOME_PAGE } from '../../copy.ts';
import text from '../text.module.css';
import styles from './cards.module.css';
import { FactLink } from './parts.tsx';
import { StateChip } from '../../../../shared/status/StateChip.tsx';

const T = HOME_PAGE.team;

type Person = NonNullable<WsHome['team']>['people'][number];

export function TeamCard({ data: team }: { data: NonNullable<WsHome['team']> }): ReactNode {
  const facts: readonly { term: string; value: string; href: string | null }[] = [
    { term: T.reports, value: formatCount(team.reports), href: null },
    { term: T.progress, value: team.averageProgress === null ? T.emptyAvg : HOME_PAGE.percent(team.averageProgress), href: null },
    { term: T.atRisk, value: formatCount(team.goalsAtRisk), href: '/goals?view=team' },
    { term: T.behind, value: formatCount(team.targetsBehind), href: '/targets?view=team&pace=behind' },
    { term: T.approvals, value: formatCount(team.approvalsWaiting), href: '/goals?view=team' },
    { term: T.assessments, value: formatCount(team.assessmentsWaiting), href: '/reviews?tab=team' },
  ];
  return (
    <Card as="section" fixed className="motion-rise" icon="users" heading={T.title} more={{ label: T.more, items: [{ id: 'open', label: T.insights, href: '/insights' }] }}>
      <div className={styles.cardBody}>
        {/* ADOPT: SummaryRow (these label-over-value columns are the pattern; their figures take countTone there) */}
        <ul className={styles.teamFacts} role="list">
          {facts.map((fact) => (
            <li key={fact.term} className={styles.fact}>
              <span className={text.meta}>{fact.term}</span>
              <span className={text.title}>{fact.href === null ? fact.value : <FactLink term={fact.term} href={fact.href}>{fact.value}</FactLink>}</span>
            </li>
          ))}
        </ul>
        {team.people.length === 0 ? null : (
          <DataTable<Person>
            caption={T.lookFirst}
            showCaption
            density="compact"
            rows={team.people.slice(0, 4)}
            rowKey={(entry) => entry.person.id}
            rowHref={(entry) => `/people?person=${entry.person.id}`}
            columns={[
              { id: 'person', header: T.person, cell: (entry) => entry.person.displayName, width: '50%' },
              { id: 'progress', header: T.progressShort, align: 'end', cell: (entry) => (entry.averageProgress === null ? T.noGoals : HOME_PAGE.percent(entry.averageProgress)) },
              {
                id: 'behind',
                header: T.behindShort,
                align: 'end',
                cell: (entry) =>
                  entry.targetsBehind > 0 ? (
                    <StateChip kind="targetPace" state="behind">
                      {entry.targetsBehind}
                    </StateChip>
                  ) : (
                    HOME_PAGE.noValue
                  ),
              },
            ]}
          />
        )}
      </div>
    </Card>
  );
}
