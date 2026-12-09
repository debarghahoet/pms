// The results' headline figures: the average rating against the person's own, how many answered, and how many groups
// are shown. A figure is a number and its words; the average carries its comparison (rule 7).
import type { WsFeedbackResults } from '@pms/contracts/api';
import { KpiStrip, KpiStripItem } from '@pms/ui';
import type { ReactNode } from 'react';
import { FEEDBACK } from '../copy.ts';
import { overallOf, selfOf } from './scores.ts';

export function ResultTiles({ data, full }: { data: WsFeedbackResults; full: boolean }): ReactNode {
  const overall = overallOf(data);
  const self = selfOf(data);
  const submitted = data.responses.filter((response) => response.state === 'submitted').length;
  const declined = data.responses.filter((response) => response.state === 'declined').length;
  const shownGroups = new Set(data.ratings.flatMap((rating) => rating.groups.filter((group) => !group.withheld).map((group) => group.relationship)));
  const totalGroups = shownGroups.size + data.withheldGroups.length;
  const T = FEEDBACK.results.tiles;
  return (
    <KpiStrip aria-label={T.label}>
      <KpiStripItem
        label={T.overall}
        info={T.overallInfo}
        value={overall === null ? '–' : overall.average}
        countUp={overall === null ? false : { minimumFractionDigits: 1, maximumFractionDigits: 1 }}
        {...(overall === null ? {} : { unit: T.overallUnit })}
        {...(overall !== null && self !== null
          ? { delta: { value: overall.average - self, period: full ? T.overallVsSelfFull : T.overallVsSelf, format: { maximumFractionDigits: 1 } }, goodDirection: 'none' as const }
          : { helper: overall === null ? T.overallNone : '' })}
      />
      {full ? <KpiStripItem label={T.responses} info={T.responsesInfo} value={submitted} countUp {...(data.responses.length === 0 ? {} : { unit: T.responsesOf(data.responses.length) })} helper={T.responsesHelp(declined)} /> : null}
      <KpiStripItem label={T.groups} info={T.groupsInfo} value={shownGroups.size} countUp {...(totalGroups === 0 ? {} : { unit: T.groupsOf(totalGroups) })} />
    </KpiStrip>
  );
}
