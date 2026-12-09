// The figures above My reviews: the stage the person's review is at, when their next step is due, how many reviews wait on
// them and, for a manager, how many assessments they still owe. Each opens what it counts; they keep their boxes while
// loading. Imported by the skeleton, so it stays small.
import type { WsReviewMineItem, WsReviewTeam } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { formatDate } from '../../../format.ts';
import { CardGrid } from '../../../shared/layout.tsx';
import { Kpi } from '../../_kit/Kpi.tsx';
import { REVIEWS } from '../copy.ts';
import { daysLeft, needsYou, percentOf, reviewHref, reviewsHref } from '../model.ts';

export interface MineTilesProps {
  /** The person's reviews, the ones that need them first; null while they load. */
  items: readonly WsReviewMineItem[] | null;
  /** A manager's team for the assessments left: null while unread or when it could not be read, undefined for someone who manages nobody. */
  team: WsReviewTeam | null | undefined;
  today: string;
}

export function MineTiles({ items, team, today }: MineTilesProps): ReactNode {
  const loading = items === null;
  const waiting = (items ?? []).filter(needsYou);
  const current = waiting[0] ?? items?.[0];
  const due = current?.next === 'write_self' ? current.selfDueOn : null;
  const toWrite = team?.items.filter((row) => row.canWrite).length ?? 0;
  const direct = team?.items.filter((row) => row.direct) ?? [];
  const written = direct.filter((row) => row.managerSubmitted).length;
  const days = due === null ? null : daysLeft(due, today);
  return (
    <CardGrid columns={team === undefined ? 3 : 4} dense>
      <Kpi
        label={REVIEWS.mine.tiles.stage}
        value={current === undefined ? REVIEWS.mine.tiles.noReview : REVIEWS.stage[current.cycle.state]}
        loading={loading}
        helper={current === undefined ? REVIEWS.mine.tiles.noReviewHelp : current.cycle.name}
        {...(current === undefined ? {} : { href: reviewHref(current.id), linkText: REVIEWS.mine.tiles.openStage })}
      />
      <Kpi
        label={REVIEWS.mine.tiles.due}
        value={days === null ? '–' : REVIEWS.mine.tiles.inDays(days)}
        tone={days !== null && days < 0 ? 'danger' : days !== null && days <= 3 ? 'warning' : 'neutral'}
        loading={loading}
        helper={due === null ? REVIEWS.mine.tiles.nothingDue : REVIEWS.mine.tiles.selfDue(formatDate(due, { dense: true, today }))}
        {...(current === undefined || due === null ? {} : { href: reviewHref(current.id), linkText: REVIEWS.mine.tiles.openDue })}
      />
      <Kpi
        label={REVIEWS.mine.tiles.needsYou}
        value={waiting.length}
        unit={REVIEWS.mine.tiles.ofReviews(items?.length ?? 0)}
        tone={waiting.length > 0 ? 'warning' : 'neutral'}
        loading={loading}
        helper={waiting.length > 0 ? REVIEWS.mine.tiles.needsYouSome : REVIEWS.mine.tiles.needsYouNone}
        {...(waiting[0] === undefined ? {} : { href: reviewHref(waiting[0].id), linkText: REVIEWS.mine.tiles.openNeeds })}
      />
      {team === undefined ? null : (
        <Kpi
          label={REVIEWS.mine.tiles.team}
          value={team === null ? null : toWrite}
          {...(team === null ? {} : { unit: REVIEWS.team.tiles.ofPeople(direct.length) })}
          tone={toWrite > 0 ? 'warning' : 'neutral'}
          loading={loading}
          meter={{ value: percentOf(written, direct.length), label: REVIEWS.mine.tiles.team }}
          helper={team === null ? REVIEWS.mine.tiles.teamFailed : team.cycle === null ? REVIEWS.mine.tiles.teamNoCycle : REVIEWS.team.tiles.share(percentOf(written, direct.length))}
          href={reviewsHref({}, { tab: 'team', show: 'todo' })}
          linkText={REVIEWS.mine.tiles.openTeam}
        />
      )}
    </CardGrid>
  );
}
