// The results' headline figures: the average rating against the person's own, how many answered, and how many groups
// are shown. A figure is a number and its words; the average carries its comparison (rule 7).
import type { WsFeedbackResults } from '@pms/contracts/api';
import { Delta, StatTile } from '@pms/ui';
import type { ReactNode } from 'react';
import { CardGrid } from '../../../shared/layout.tsx';
import { FEEDBACK } from '../copy.ts';
import { overallOf, selfOf } from './scores.ts';

export function ResultTiles({ data, full }: { data: WsFeedbackResults; full: boolean }): ReactNode {
  const overall = overallOf(data);
  const self = selfOf(data);
  const submitted = data.responses.filter((response) => response.state === 'submitted').length;
  const declined = data.responses.filter((response) => response.state === 'declined').length;
  const shownGroups = new Set(data.ratings.flatMap((rating) => rating.groups.filter((group) => !group.withheld).map((group) => group.relationship)));
  const totalGroups = shownGroups.size + data.withheldGroups.length;
  return (
    <CardGrid columns={3} dense>
      <StatTile
        label={FEEDBACK.results.tiles.overall}
        value={overall === null ? FEEDBACK.results.tiles.overallNone : overall.average}
        countUp={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
        {...(overall === null ? {} : { unit: FEEDBACK.results.tiles.overallUnit })}
        helper={
          overall !== null && self !== null ? (
            <Delta value={overall.average - self} goodDirection="none" period={full ? FEEDBACK.results.tiles.overallVsSelfFull : FEEDBACK.results.tiles.overallVsSelf} format={{ maximumFractionDigits: 1 }} />
          ) : (
            FEEDBACK.results.tiles.overallNone
          )
        }
      />
      {full ? (
        <StatTile
          label={FEEDBACK.results.tiles.responses}
          value={submitted}
          countUp
          unit={FEEDBACK.results.tiles.responsesOf(data.responses.length)}
          helper={FEEDBACK.results.tiles.responsesHelp(declined)}
        />
      ) : null}
      <StatTile label={FEEDBACK.results.tiles.groups} value={shownGroups.size} countUp unit={FEEDBACK.results.tiles.groupsOf(totalGroups)} helper={FEEDBACK.results.tiles.groupsHelp} />
    </CardGrid>
  );
}
