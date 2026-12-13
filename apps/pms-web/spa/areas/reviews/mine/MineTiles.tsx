// The figures above My reviews: when the person's next step is due, how many reviews wait on them and, for a manager, how
// many assessments they still owe. Each opens what it counts; they keep their boxes while
// loading. Imported by the skeleton, so it stays small.
import { KpiStrip } from '@pms/ui';
import type { WsReviewMineItem, WsReviewTeam } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { formatDate } from '../../../format.ts';
import { countTone } from '../../../shared/status/kpiTone.ts';
import { Kpi } from '../../_kit/Kpi.tsx';
import { REVIEWS } from '../copy.ts';
import { sharedOverdue } from '../team/TeamTiles.tsx';
import { awaitsAssessment, daysLeft, needsYou, reviewHref, reviewsHref, selfDueNote, teamTileNote } from '../model.ts';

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
  const toWrite = team?.cycle == null ? 0 : team.items.filter((row) => awaitsAssessment(row, team.cycle?.state ?? 'draft')).length;
  const direct = team?.items.filter((row) => row.direct) ?? [];
  const days = due === null ? null : daysLeft(due, today);
  // the review's stage is the chip on its card below; the tiles hold only what the person has to do and when
  return (
    <KpiStrip>
      <Kpi
        label={REVIEWS.mine.tiles.due}
        value={days === null ? '—' : REVIEWS.mine.tiles.inDays(days)}
        tone={days !== null && days < 0 ? countTone('overdue', 1) : days !== null && days <= 3 ? countTone('entry_due', 1) : countTone('neutral', 0)}
        loading={loading}
        helper={loading ? '' : due === null ? selfDueNote(current) : REVIEWS.mine.tiles.selfDue(formatDate(due, { dense: true, today }))}
        {...(current === undefined || due === null ? {} : { href: reviewHref(current.id), linkText: REVIEWS.mine.tiles.openDue })}
      />
      <Kpi
        label={REVIEWS.mine.tiles.needsYou}
        value={waiting.length}
        unit={REVIEWS.mine.tiles.ofReviews(items?.length ?? 0)}
        tone={countTone('entry_due', waiting.length)}
        loading={loading}
        helper=""
        {...(waiting[0] === undefined ? {} : { href: reviewHref(waiting[0].id), linkText: REVIEWS.mine.tiles.openNeeds })}
      />
      {team === undefined ? null : (
        <Kpi
          label={REVIEWS.mine.tiles.team}
          value={team === null ? null : toWrite}
          {...(team === null ? {} : { unit: REVIEWS.team.tiles.ofPeople(direct.length) })}
          tone={countTone(team?.cycle != null && sharedOverdue(team.items, team.cycle.state, today) ? 'overdue' : 'entry_due', toWrite)}
          loading={loading}
          helper={loading ? '' : teamTileNote(team)}
          href={reviewsHref({}, { tab: 'team', show: 'todo' })}
          linkText={REVIEWS.mine.tiles.openTeam}
        />
      )}
    </KpiStrip>
  );
}
