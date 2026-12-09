// The three figures above the team table: self reviews in, assessments to write and assessments written. The middle one opens
// the list of what is left to write.
import { KpiStrip } from '@pms/ui';
import type { WsReviewTeam } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { countTone } from '../../../shared/status/kpiTone.ts';
import { Kpi } from '../../_kit/Kpi.tsx';
import { REVIEWS } from '../copy.ts';
import { reviewsHref, type ReviewsSearch } from '../model.ts';

const T = REVIEWS.team.tiles;

export function TeamTiles({ items, search }: { items: WsReviewTeam['items']; search: ReviewsSearch }): ReactNode {
  const toWrite = items.filter((item) => item.canWrite).length;
  const direct = items.filter((item) => item.direct);
  const selfIn = items.filter((item) => item.selfSubmitted).length;
  const written = direct.filter((item) => item.managerSubmitted).length;
  return (
    <KpiStrip>
      <Kpi label={T.selfIn} value={selfIn} unit={T.ofPeople(items.length)} tone={countTone('neutral', selfIn)} helper="" />
      <Kpi
        label={T.toWrite}
        value={toWrite}
        unit={T.ofPeople(direct.length)}
        tone={countTone('entry_due', toWrite)}
        helper=""
        {...(toWrite === 0 ? {} : { href: reviewsHref({ ...search, tab: 'team' }, { show: 'todo' }), linkText: T.show })}
      />
      <Kpi label={T.written} value={written} unit={T.ofPeople(direct.length)} tone={countTone('neutral', written)} helper="" />
    </KpiStrip>
  );
}
