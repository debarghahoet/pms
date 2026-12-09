// "Your team" (managers): the counts that need a manager, each a link, as the kit's summary row, and under it a compact table of
// the reports to look at first, with a link to Insights for everyone else. One topic.
import type { WsHome } from '@pms/contracts/api';
import { Card, DataTable, SummaryRow } from '@pms/ui';
import type { ReactNode } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { formatCount } from '../../../../format.ts';
import { HOME_PAGE } from '../../copy.ts';
import styles from './cards.module.css';
import { FactLink } from './parts.tsx';
import { StateChip } from '../../../../shared/status/StateChip.tsx';

const T = HOME_PAGE.team;

type Person = NonNullable<WsHome['team']>['people'][number];

/** The manager's six counts as the kit's summary row: label over value, each count that has records behind it a link. */
export function TeamFacts({ data: team }: { data: NonNullable<WsHome['team']> }): ReactNode {
  const link = (term: string, value: string, href: string): ReactNode => <FactLink term={term} href={href}>{value}</FactLink>;
  return (
    <SummaryRow
      aria-label={T.figures}
      columns={[
        { id: 'reports', label: T.reports, value: formatCount(team.reports) },
        { id: 'progress', label: T.progress, value: team.averageProgress === null ? <span title={T.emptyAvg}>{HOME_PAGE.noFigure}<VisuallyHidden elementType="span">{`. ${T.emptyAvg}`}</VisuallyHidden></span> : HOME_PAGE.percent(team.averageProgress) },
        { id: 'risk', label: T.atRisk, value: link(T.atRisk, formatCount(team.goalsAtRisk), '/goals?view=team') },
        { id: 'behind', label: T.behind, value: link(T.behind, formatCount(team.targetsBehind), '/targets?view=team&pace=behind') },
        { id: 'approvals', label: T.approvals, value: link(T.approvals, formatCount(team.approvalsWaiting), '/goals?view=team') },
        { id: 'assessments', label: T.assessments, value: link(T.assessments, formatCount(team.assessmentsWaiting), '/reviews?tab=team') },
      ]}
    />
  );
}

/** The reports to look at first, in a card of the panel row's height, with a link to Insights for everyone else. */
export function TeamCard({ data: team }: { data: NonNullable<WsHome['team']> }): ReactNode {
  return (
    <Card as="section" fixed className="motion-rise" icon="users" heading={T.lookFirst} more={{ label: T.more, items: [{ id: 'open', label: T.insights, href: '/insights' }] }}>
      <div className={styles.cardBody}>
        <DataTable<Person>
          caption={T.lookFirst}
          flush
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
      </div>
    </Card>
  );
}
