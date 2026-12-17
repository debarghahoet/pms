// Team reviews: the reviews of the people the person manages, directly or lower down, in one cycle. A manager writes the
// assessment of each direct report; those above read. The figures lead, each opening the list behind it.
import { Button, Card, FilterSelect } from '@pms/ui';
import type { ReactNode } from 'react';
import { istToday } from '../../../format.ts';
import { DashRow } from '../../_kit/dash.tsx';
import { usePaged } from '../../_kit/paging.tsx';
import { PageEmpty, PageError } from '../../../shared/layout.tsx';
import { CycleToolbar } from '../components/CycleToolbar.tsx';
import { ReviewsFrame } from '../components/ReviewsFrame.tsx';
import { useGo } from '../components/useGo.ts';
import { teamColumns } from '../columns.ts';
import { REVIEWS } from '../copy.ts';
import { awaitsAssessment, reviewHref, reviewsHref, sharedDue } from '../model.ts';
import { useReviewsTab } from '../useReviewsTab.ts';
import { TeamTable } from './TeamTable.tsx';
import { TeamTiles } from './TeamTiles.tsx';

const T = REVIEWS.team;

export function TeamTab(): ReactNode {
  const { loaded, tabs, search } = useReviewsTab('team');
  const go = useGo();
  const { cycle, cycles, items: all } = loaded.data;
  const todo = cycle === null ? [] : all.filter((item) => awaitsAssessment(item, cycle.state));
  const rows = search.show === 'todo' ? todo : all;
  const next = all.find((item) => item.canWrite);
  const today = istToday();
  // one due date for everyone is said once, in the figures; a Due column is for rows that differ, judged on the whole cycle, not on a page
  const oneDue = cycle === null || sharedDue(all, cycle.state).shared;
  const paged = usePaged(rows, 10, `${cycle?.id ?? ''}|${search.show ?? ''}`, REVIEWS.calibration.table.page);

  const action =
    next === undefined ? null : (
      <Button variant="primary" data-tour="reviews.primary" onPress={() => go(reviewHref(next.id))}>
        {T.primary}
      </Button>
    );

  const noMatch = { message: T.noMatch.title, action: <Button variant="quiet" size="sm" onPress={() => go(reviewsHref({ ...search, tab: 'team' }, { show: undefined }))}>{T.noMatch.action}</Button> };

  return (
    <ReviewsFrame tabs={tabs} current="team" actions={action}>
      {loaded.outOfDate ? <PageError variant="warning" /> : null}
      {cycle === null ? (
        <PageEmpty title={T.empty.title} placeholder={{ kind: 'table', columns: teamColumns(false) }} />
      ) : (
        <>
          <CycleToolbar
            label={T.filtersLabel}
            cycles={cycles}
            value={cycle.id}
            onChange={(id) => go(reviewsHref({ tab: 'team' }, { cycle: id }))}
            filter={
              <FilterSelect
                label={T.show}
                allLabel={T.showAll}
                options={[{ id: 'todo', name: T.showTodo }]}
                value={search.show === 'todo' ? 'todo' : undefined}
                onChange={(id) => go(reviewsHref({ ...search, tab: 'team' }, { show: id === 'todo' ? 'todo' : undefined }))}
              />
            }
          />
          {/* a card of the chart row's height: what does not fit scrolls inside it and the pager sits in its foot, so the card never grows */}
          <DashRow height="chart" columns="1" tour="reviews.list">
            <Card as="section" fixed icon="users" heading={T.heading} footer={paged.pager}>
              <TeamTable rows={paged.rows} state={cycle.state} today={today} showDue={!oneDue} empty={all.length > 0 ? noMatch : { message: T.empty.title }} />
            </Card>
          </DashRow>
          <TeamTiles items={all} search={search} state={cycle.state} today={today} />
        </>
      )}
    </ReviewsFrame>
  );
}
