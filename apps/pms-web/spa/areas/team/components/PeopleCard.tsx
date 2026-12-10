// "People": one row for each person of the team, those who need a look first and then by name, ten to a page with the pager in the card's
// foot. Rows are one line at the table's own height; the card is the row's height, so a longer page scrolls inside it under the header.
// Each row opens the person's summary in a drawer (`?person=`), which links on to their page.
import type { WsTeamMember } from '@pms/contracts/api';
import { Avatar, Card, DataTable, EmptyState, ProgressBar, StatusChip } from '@pms/ui';
import type { ReactNode } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { formatDate } from '../../../format.ts';
import { StateChip } from '../../../shared/status/StateChip.tsx';
import { usePaged } from '../../_kit/paging.tsx';
import { PEOPLE_COLUMNS } from '../columns.ts';
import { TEAM } from '../copy.ts';
import { attentionTotal, peopleFor, PEOPLE_PAGE, sortedPeople } from '../model.ts';
import { teamHref, type TeamSearch } from '../route.ts';
import styles from './team.module.css';

const P = TEAM.people;

/** A review stage as its chip. */
function stageChip(stage: NonNullable<WsTeamMember['reviewStage']>): ReactNode {
  return (
    <StateChip kind="personReview" state={stage}>
      {P.stage[stage]}
    </StateChip>
  );
}

export interface PeopleCardProps {
  people: readonly WsTeamMember[];
  search: TeamSearch;
  today: string;
}

export function PeopleCard({ people, search, today }: PeopleCardProps): ReactNode {
  const shown = sortedPeople(peopleFor(people, search.show));
  const paged = usePaged(shown, PEOPLE_PAGE, search.show ?? 'all', P.paging);
  const cells: Record<string, (m: WsTeamMember) => ReactNode> = {
    person: (m) => (
      <span className={styles.person}>
        <Avatar name={m.person.displayName} size="sm" />
        <span className={styles.name}>{m.person.displayName}</span>
      </span>
    ),
    lastOneOnOne: (m) => (m.lastOneOnOneOn === null ? P.none : formatDate(m.lastOneOnOneOn, { dense: true, today })),
    review: (m) => (m.reviewStage === null ? P.none : stageChip(m.reviewStage)),
    attention: (m) => {
      const total = attentionTotal(m.attention);
      return total === 0 ? (
        P.none
      ) : (
        <StatusChip family="attention">
          {total}
          <VisuallyHidden elementType="span">{` ${P.attentionName(total)}`}</VisuallyHidden>
        </StatusChip>
      );
    },
    progress: (m) =>
      m.goalProgress === null ? (
        P.none
      ) : (
        <div className={styles.meter}>
          <ProgressBar label={`${m.person.displayName}: ${TEAM.kpi.progress}`} hideLabel value={m.goalProgress} valueText={`${m.goalProgress}%`} size="sm" />
        </div>
      ),
    targets: (m) => <span className={styles.figure}>{m.targetAchievement === null ? P.none : `${m.targetAchievement}%`}</span>,
  };
  return (
    <Card
      as="section"
      fixed
      className="motion-rise"
      padding="sm"
      icon="users"
      heading={P.title}
      more={{ label: P.more, items: [{ id: 'insights', label: P.openInsights, href: '/insights' }] }}
      {...(paged.pager === null ? {} : { footer: paged.pager })}
    >
      <DataTable<WsTeamMember>
        caption={P.caption}
        flush
        truncate
        columns={PEOPLE_COLUMNS.map((column) => ({ ...column, cell: cells[column.id] ?? (() => null) }))}
        rows={paged.rows}
        rowKey={(m) => m.person.id}
        rowHref={(m) => teamHref({ ...search, person: m.person.id })}
        {...(shown.length === 0 && search.show !== undefined ? { empty: <EmptyState title={P.noMatch[search.show]} /> } : {})}
      />
    </Card>
  );
}
