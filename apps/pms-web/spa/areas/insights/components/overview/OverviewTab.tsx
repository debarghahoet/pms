// The Overview tab for a loaded answer: the figures, or, when there is nothing to measure, the same figures at zero and one empty
// card in the chart row's height with the one thing to do.
import type { WsInsightsOverview } from '@pms/contracts/api';
import type { ReactNode } from 'react';
import { DashRow } from '../../../_kit/dash.tsx';
import { INSIGHTS } from '../../copy.ts';
import type { InsightsSearch } from '../../search.ts';
import { EmptyInsights, NoneInDepartment } from '../NoPeople.tsx';
import { OverviewBody } from './OverviewBody.tsx';
import { Tiles } from './Tiles.tsx';

export interface OverviewTabProps {
  data: WsInsightsOverview;
  search: InsightsSearch;
  /** Add people: offered to an admin who has just started. Left out when nothing can be added (viewing as someone). */
  onAddPeople: (() => void) | undefined;
  /** An admin's Insights cover everyone, not only the people they lead: the empty line says so. */
  everyone: boolean;
  onOpenGoals: () => void;
  onShowAllDepartments: () => void;
}

/** True when there is nothing to measure yet: no goal, target, one-on-one, feedback request or review. */
function isBare(o: WsInsightsOverview): boolean {
  return o.goals.active + o.goals.awaitingApproval === 0 && o.targets.count === 0 && o.oneOnOnes.held === 0 && o.oneOnOnes.previousHeld === 0 && o.feedback.asked === 0 && o.reviews.total === 0;
}

export function OverviewTab({ data, search, onAddPeople, everyone, onOpenGoals, onShowAllDepartments }: OverviewTabProps): ReactNode {
  if (search.department !== undefined && data.people === 0) {
    return (
      <DashRow height="chart" columns="1" tour="insights.list">
        <NoneInDepartment onShowAll={onShowAllDepartments} />
      </DashRow>
    );
  }
  if (!isBare(data)) return <OverviewBody overview={data} search={search} />;
  // on their own, an admin's first step is to add people; everyone else's is a goal
  const action =
    onAddPeople !== undefined && data.people <= 1
      ? { label: INSIGHTS.people.none.add, onPress: onAddPeople }
      : { label: INSIGHTS.empty.action, onPress: onOpenGoals };
  return (
    <>
      <Tiles overview={data} search={search} />
      <DashRow height="chart" columns="1" tour="insights.list">
        <EmptyInsights everyone={everyone} action={action} />
      </DashRow>
    </>
  );
}
