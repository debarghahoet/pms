// "Your team" (managers): the counts that need a manager, each a link, and the reports to look at first. One topic.
import type { WsHome } from '@pms/contracts/api';
import { Card, ProgressBar, StatusChip, SummaryList } from '@pms/ui';
import type { ReactNode } from 'react';
import { HOME_PAGE } from '../../copy.ts';
import { formatCount } from '../../../../format.ts';
import { SubHeading } from '../SubHeading.tsx';
import styles from './cards.module.css';
import { FactLink, Meta, MiniList, PersonRow, SeeAll } from './parts.tsx';

const T = HOME_PAGE.team;

export function TeamCard({ data: team }: { data: NonNullable<WsHome['team']> }): ReactNode {
  return (
    <Card as="section" className="motion-rise" heading={T.title} description={T.note} actions={<SeeAll href="/insights">{T.insights}</SeeAll>}>
      <div className={styles.cardBody}>
        <SummaryList
          variant="rows"
          items={[
            { term: T.reports, value: formatCount(team.reports) },
            { term: T.progress, value: team.averageProgress === null ? T.emptyAvg : HOME_PAGE.percent(team.averageProgress) },
            { term: T.atRisk, value: <FactLink term={T.atRisk} href="/goals?view=team">{formatCount(team.goalsAtRisk)}</FactLink> },
            { term: T.behind, value: <FactLink term={T.behind} href="/targets?view=team&pace=behind">{formatCount(team.targetsBehind)}</FactLink> },
            { term: T.approvals, value: <FactLink term={T.approvals} href="/goals?view=team">{formatCount(team.approvalsWaiting)}</FactLink> },
            { term: T.assessments, value: <FactLink term={T.assessments} href="/reviews?tab=team">{formatCount(team.assessmentsWaiting)}</FactLink> },
          ]}
        />
        <SubHeading>{T.lookFirst}</SubHeading>
        <MiniList>
          {team.people.map((entry) => (
            <PersonRow
              key={entry.person.id}
              name={entry.person.displayName}
              href={`/people?person=${entry.person.id}`}
              linkText={entry.person.displayName}
              chip={
                entry.targetsBehind > 0 ? (
                  <StatusChip tone="warning" icon="triangle">
                    {T.behindChip(entry.targetsBehind)}
                  </StatusChip>
                ) : null
              }
            >
              {entry.averageProgress === null ? <Meta>{T.noGoals}</Meta> : <ProgressBar label={entry.person.displayName} hideLabel size="sm" value={entry.averageProgress} />}
            </PersonRow>
          ))}
        </MiniList>
      </div>
    </Card>
  );
}
