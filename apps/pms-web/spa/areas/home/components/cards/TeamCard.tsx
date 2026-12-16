// "Your team" (managers): the counts that need a manager, each a link, as the kit's summary row, and under it a table of
// the reports to look at first, with a link to Insights for everyone else. One topic.
import type { WsHome } from '@pms/contracts/api';
import { Card, DataTable, EmptyCard, SummaryRow } from '@pms/ui';
import type { ReactNode } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { formatCount } from '../../../../format.ts';
import type { PeriodState } from '../../../../shared/period.ts';
import { HOME_PAGE } from '../../copy.ts';
import styles from './cards.module.css';
import { FactLink } from './parts.tsx';
import { StateChip } from '../../../../shared/status/StateChip.tsx';

const T = HOME_PAGE.team;

type Person = NonNullable<WsHome['team']>['people'][number];

/**
 * The manager's four counts as the kit's summary row: label over value, each count that has records behind it a link. The goals to
 * approve and the manager reviews to write are rows of "Needs your attention", so they are not counted here again (ui-standards 5.3).
 */
export function TeamFacts({ data: team, state, quarter }: { data: NonNullable<WsHome['team']>; state: PeriodState; quarter: string }): ReactNode {
  const noGoals = T.emptyAvg(state, quarter);
  const link = (term: string, value: string, href: string): ReactNode => <FactLink term={term} href={href}>{value}</FactLink>;
  return (
    <SummaryRow
      fixed
      aria-label={T.figures}
      columns={[
        { id: 'reports', label: T.reports, value: formatCount(team.reports) },
        { id: 'progress', label: T.progress, value: team.averageProgress === null ? <span title={noGoals}><span aria-hidden="true">{HOME_PAGE.noFigure}</span><VisuallyHidden elementType="span">{noGoals}</VisuallyHidden></span> : HOME_PAGE.percent(team.averageProgress) },
        { id: 'risk', label: T.atRisk, value: link(T.atRisk, formatCount(team.goalsAtRisk), '/goals?view=team') },
        { id: 'behind', label: T.behind, value: link(T.behind, formatCount(team.targetsBehind), '/targets?view=team&pace=behind') },
      ]}
    />
  );
}

/**
 * The reports to look at first, in a card of the panel row's height, with a link to Insights for everyone else. It lists people with their figures, so it follows
 * the quarter chosen like My team does, and a quarter with no one to list has the card's own empty state.
 */
export function TeamCard({ data: team, state, quarter }: { data: NonNullable<WsHome['team']>; state: PeriodState; quarter: string }): ReactNode {
  const title = T.lookFirst;
  // the people are those the team page's rule says need a look (a goal at risk, a target behind pace, a check-in, review or action item late; in another quarter, a goal or target of that quarter), so there may be none
  if (team.people.length === 0) return <EmptyCard icon="users" kind="rows" heading={title} message={T.none(state, quarter)} />;
  return (
    <Card as="section" fixed icon="users" heading={title} more={{ label: T.more, items: [{ id: 'open', label: T.insights, href: '/insights' }] }}>
      <div className={styles.cardBody}>
        <DataTable<Person>
          caption={title}
          flush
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
