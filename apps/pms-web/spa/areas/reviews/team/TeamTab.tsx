// Team reviews: the reviews of the people the person manages, directly or lower down, in one cycle. A manager writes the
// assessment of each direct report; those above read. The figures lead, each opening the list behind it.
import { Button } from '@pms/ui';
import type { ReactNode } from 'react';
import { istToday } from '../../../format.ts';
import { PageEmpty, PageError, Section } from '../../../shared/layout.tsx';
import { FilterBar } from '../components/fields.tsx';
import { ReviewsFrame } from '../components/ReviewsFrame.tsx';
import { useGo } from '../components/useGo.ts';
import { REVIEWS } from '../copy.ts';
import { reviewHref, reviewsHref } from '../model.ts';
import { useReviewsTab } from '../useReviewsTab.ts';
import { TeamTable } from './TeamTable.tsx';
import { TeamTiles } from './TeamTiles.tsx';

const T = REVIEWS.team;

export function TeamTab(): ReactNode {
  const { loaded, tabs, search } = useReviewsTab('team');
  const go = useGo();
  const { cycle, cycles, items: all } = loaded.data;
  const todo = all.filter((item) => item.canWrite);
  const rows = search.show === 'todo' ? todo : all;
  const next = todo[0];

  const action =
    next === undefined ? null : (
      <Button variant="primary" data-tour="reviews.primary" onPress={() => go(reviewHref(next.id))}>
        {T.primary}
      </Button>
    );

  const noMatch = (
    <PageEmpty title={T.noMatch.title} level={3} action={<Button onPress={() => go(reviewsHref({ ...search, tab: 'team' }, { show: undefined }))}>{T.noMatch.action}</Button>}>
      {T.noMatch.body}
    </PageEmpty>
  );
  /** Nothing to review yet: an h2 under the page's title when it stands alone, an h3 inside the table's section. */
  const nothing = (level: 2 | 3): ReactNode => (
    <PageEmpty
      title={T.empty.title}
      level={level}
      action={
        <Button variant="primary" data-tour="reviews.primary" onPress={() => go(reviewsHref({}, {}))}>
          {T.empty.action}
        </Button>
      }
    >
      {T.empty.body}
    </PageEmpty>
  );

  return (
    <ReviewsFrame tabs={tabs} current="team" actions={action}>
      {loaded.outOfDate ? <PageError variant="warning" /> : null}
      {cycle === null ? (
        nothing(2)
      ) : (
        <>
          <TeamTiles items={all} search={search} />
          <Section title={T.heading} tour="reviews.list">
            <FilterBar
              label={T.filtersLabel}
              cycle={
                cycles.length > 1
                  ? { label: T.cycle, items: cycles.map((c) => ({ id: c.id, name: c.name })), value: cycle.id, onChange: (id) => go(reviewsHref({ tab: 'team' }, { cycle: id })) }
                  : undefined
              }
              show={{
                label: T.show,
                items: [
                  { id: 'all', name: T.showAll },
                  { id: 'todo', name: T.showTodo },
                ],
                value: search.show ?? 'all',
                onChange: (id) => go(reviewsHref({ ...search, tab: 'team' }, { show: id === 'todo' ? 'todo' : undefined })),
              }}
            />
            <TeamTable rows={rows} state={cycle.state} today={istToday()} empty={all.length > 0 ? noMatch : nothing(3)} />
          </Section>
        </>
      )}
    </ReviewsFrame>
  );
}
