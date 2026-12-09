// The three figures above the team table: self reviews in, assessments to write and assessments written. The middle one opens
// the list of what is left to write.
import type { WsReviewTeam } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { CardGrid } from '../../../shared/layout.tsx';
import { Kpi } from '../../_kit/Kpi.tsx';
import { REVIEWS } from '../copy.ts';
import { percentOf, reviewsHref, type ReviewsSearch } from '../model.ts';

const T = REVIEWS.team.tiles;

export function TeamTiles({ items, search }: { items: WsReviewTeam['items']; search: ReviewsSearch }): ReactNode {
  const toWrite = items.filter((item) => item.canWrite).length;
  const direct = items.filter((item) => item.direct);
  const selfIn = items.filter((item) => item.selfSubmitted).length;
  const written = direct.filter((item) => item.managerSubmitted).length;
  return (
    <CardGrid columns={3} dense>
      <Kpi label={T.selfIn} value={selfIn} unit={T.ofPeople(items.length)} meter={{ value: percentOf(selfIn, items.length), label: T.selfIn }} helper={T.share(percentOf(selfIn, items.length))} />
      <Kpi
        label={T.toWrite}
        value={toWrite}
        unit={T.ofPeople(direct.length)}
        tone={toWrite > 0 ? 'warning' : 'neutral'}
        helper={toWrite === 0 ? T.allDone : T.waiting}
        {...(toWrite === 0 ? {} : { href: reviewsHref({ ...search, tab: 'team' }, { show: 'todo' }), linkText: T.show })}
      />
      <Kpi
        label={T.written}
        value={written}
        unit={T.ofPeople(direct.length)}
        meter={{ value: percentOf(written, direct.length), label: T.written, tone: 'positive' }}
        helper={T.share(percentOf(written, direct.length))}
      />
    </CardGrid>
  );
}
