// Team reviews: the reviews of the people the person manages, directly or lower down, in one cycle. A manager writes the
// assessment of each direct report; those above read. The figures lead, each opening the list behind it.
import type { WsReviewTeam, WsReviewTeamItem } from '@pms/contracts/api';
import { Button, DataTable, Select, SelectItem, StatusChip, Toolbar, cx } from '@pms/ui';
import { useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { istToday } from '../../format.ts';
import { CardGrid, PageEmpty, PageError } from '../../shared/layout.tsx';
import { Kpi } from '../_kit/Kpi.tsx';
import { TEAM_COLUMNS } from './columns.ts';
import { REVIEWS } from './copy.ts';
import { percentOf, reviewHref, reviewsHref, type ReviewsSearch, type ReviewsTab } from './model.ts';
import { DueText, GradeChip, PersonCell, ReviewsFrame } from './parts.tsx';
import styles from './reviews.module.css';

export interface TeamTabProps {
  data: WsReviewTeam;
  outOfDate: boolean;
  tabs: readonly ReviewsTab[];
  search: ReviewsSearch;
}

function assessmentChip(item: WsReviewTeamItem, state: string): ReactNode {
  if (item.managerSubmitted) return <StatusChip tone="positive" icon="check">{REVIEWS.team.assessment.submitted}</StatusChip>;
  if (!item.direct) return <span className={styles.muted}>{REVIEWS.team.assessment.above}</span>;
  if (item.canWrite) return <StatusChip tone="warning" icon="half-circle">{REVIEWS.team.assessment.open}</StatusChip>;
  if (state === 'draft' || state === 'self_review') return <StatusChip icon="circle">{REVIEWS.team.assessment.waiting}</StatusChip>;
  return <StatusChip tone="danger" icon="error">{REVIEWS.team.assessment.missed}</StatusChip>;
}

export function TeamTab({ data, outOfDate, tabs, search }: TeamTabProps): ReactNode {
  const router = useRouter();
  const today = istToday();
  const { cycle, cycles } = data;
  const todo = data.items.filter((item) => item.canWrite);
  const items = search.show === 'todo' ? todo : data.items;
  const direct = data.items.filter((item) => item.direct);
  const selfIn = data.items.filter((i) => i.selfSubmitted).length;
  const written = direct.filter((i) => i.managerSubmitted).length;
  const go = (to: string): void => void router.navigate({ href: to });

  const action =
    todo[0] === undefined ? null : (
      <Button variant="primary" data-tour="reviews.primary" onPress={() => go(reviewHref(todo[0]?.id ?? ''))}>
        {REVIEWS.team.primary}
      </Button>
    );

  const cells: Record<string, (row: WsReviewTeamItem) => ReactNode> = {
    person: (row) => <PersonCell name={row.subject.displayName} line={row.direct ? row.subject.designation : REVIEWS.team.skipLevel} />,
    self: (row) => (row.selfSubmitted ? <StatusChip tone="positive" icon="check">{REVIEWS.team.self.submitted}</StatusChip> : <StatusChip icon="circle">{REVIEWS.team.self.waiting}</StatusChip>),
    assessment: (row) => assessmentChip(row, cycle?.state ?? 'draft'),
    grade: (row) => <GradeChip label={row.proposedGrade?.label ?? null} />,
    due: (row) =>
      cycle?.state === 'self_review' ? (
        <DueText due={row.selfDueOn} today={today} done={row.selfSubmitted} />
      ) : (
        <DueText due={row.managerDueOn} today={today} done={row.managerSubmitted} />
      ),
  };
  const columns = TEAM_COLUMNS.map((column) => ({ ...column, cell: cells[column.id] ?? (() => null) }));

  const empty =
    data.items.length > 0 ? (
      <PageEmpty title={REVIEWS.team.noMatch.title} level={3} action={<Button onPress={() => go(reviewsHref({ ...search, tab: 'team' }, { show: undefined }))}>{REVIEWS.team.noMatch.action}</Button>}>
        {REVIEWS.team.noMatch.body}
      </PageEmpty>
    ) : (
      <PageEmpty title={REVIEWS.team.empty.title} level={3} action={<Button variant="primary" data-tour="reviews.primary" onPress={() => go(reviewsHref({}, {}))}>{REVIEWS.team.empty.action}</Button>}>
        {REVIEWS.team.empty.body}
      </PageEmpty>
    );

  return (
    <ReviewsFrame tabs={tabs} current="team" actions={action}>
      {outOfDate ? <PageError variant="warning" /> : null}
      {cycle === null ? (
        empty
      ) : (
        <>
          <CardGrid columns={3} dense>
            <Kpi
              label={REVIEWS.team.tiles.selfIn}
              value={selfIn}
              unit={REVIEWS.team.tiles.ofPeople(data.items.length)}
              meter={{ value: percentOf(selfIn, data.items.length), label: REVIEWS.team.tiles.selfIn }}
              helper={REVIEWS.team.tiles.share(percentOf(selfIn, data.items.length))}
            />
            <Kpi
              label={REVIEWS.team.tiles.toWrite}
              value={todo.length}
              unit={REVIEWS.team.tiles.ofPeople(direct.length)}
              tone={todo.length > 0 ? 'warning' : 'neutral'}
              helper={todo.length === 0 ? REVIEWS.team.tiles.allDone : REVIEWS.team.tiles.waiting}
              {...(todo.length === 0 ? {} : { href: reviewsHref({ ...search, tab: 'team' }, { show: 'todo' }), linkText: REVIEWS.team.tiles.show })}
            />
            <Kpi
              label={REVIEWS.team.tiles.written}
              value={written}
              unit={REVIEWS.team.tiles.ofPeople(direct.length)}
              meter={{ value: percentOf(written, direct.length), label: REVIEWS.team.tiles.written, tone: 'positive' }}
              helper={REVIEWS.team.tiles.share(percentOf(written, direct.length))}
            />
          </CardGrid>
          <Toolbar aria-label={REVIEWS.team.filtersLabel}>
            {cycles.length > 1 ? (
              <Select<{ id: string; name: string }>
                className={cx(styles.filter)}
                label={REVIEWS.team.cycle}
                items={cycles.map((c) => ({ id: c.id, name: c.name }))}
                value={cycle.id}
                onChange={(key) => go(reviewsHref({ tab: 'team' }, { cycle: String(key) }))}
              >
                {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
              </Select>
            ) : null}
            <Select<{ id: string; name: string }>
              className={cx(styles.filter)}
              label={REVIEWS.team.show}
              items={[
                { id: 'all', name: REVIEWS.team.showAll },
                { id: 'todo', name: REVIEWS.team.showTodo },
              ]}
              value={search.show ?? 'all'}
              onChange={(key) => go(reviewsHref({ ...search, tab: 'team' }, { show: key === 'todo' ? 'todo' : undefined }))}
            >
              {(item) => <SelectItem id={item.id}>{item.name}</SelectItem>}
            </Select>
          </Toolbar>
          <div data-tour="reviews.list">
            <DataTable caption={REVIEWS.team.caption} columns={columns} rows={items} rowKey={(row) => row.id} rowHref={(row) => reviewHref(row.id)} empty={empty} />
          </div>
        </>
      )}
    </ReviewsFrame>
  );
}
