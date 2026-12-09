// The body of one tab, in the dashboard grid: the filters, the figures and what they show (the quarter by week), the approvals
// waiting (Team), and the goals in a card of their own. Presentational: the page reads the data and hands it down.
import type { WsOkrContext, WsOkrLevel, WsOkrList } from '@pms/contracts/api';
import { Card } from '@pms/ui';
import { type ReactNode, Suspense } from 'react';
import { PageError } from '../../../shared/layout.tsx';
import { elapsedPercent } from '../../../shared/status/kpiTone.ts';
import { Dash } from '../../_kit/dash.tsx';
import { GOALS, type GoalsView } from '../copy.ts';
import { Approvals } from '../lazy.ts';
import { type GoalsSearch } from '../model.ts';
import { periodKeys } from '../options.ts';
import { ApprovalsSkeleton } from './ApprovalsSkeleton.tsx';
import { Filters } from './Filters.tsx';
import { GoalsCard } from './GoalsCard.tsx';
import { Overview } from './Overview.tsx';

/** The share of the quarter gone, from the context's quarters and today; null when either is unknown or the quarter has not started. */
function elapsedOf(context: WsOkrContext | null, periodKey: string): number | null {
  const period = context?.periods.find((p) => p.key === periodKey);
  return context === null || period === undefined ? null : elapsedPercent(period.from, period.to, context.today);
}

export interface ViewBodyProps {
  view: GoalsView;
  search: GoalsSearch;
  data: WsOkrList;
  context: WsOkrContext | null;
  /** The goals waiting for this person's approval, or null when they could not be read; undefined for someone who approves nothing. */
  approvals: WsOkrList | null | undefined;
  /** A manager or an admin: the fourth figure is what waits for them. */
  manager: boolean;
  onCreate: (level: WsOkrLevel) => void;
}

export function ViewBody({ view, search, data, context, approvals, manager, onCreate }: ViewBodyProps): ReactNode {
  const drafts = view === 'drafts';
  return (
    <Dash>
      <Filters search={search} period={data.periodKey} periods={periodKeys(context, data.periodKey)} current={context?.currentPeriodKey} />
      {drafts ? null : (
        <Overview
          summary={data.summary}
          previous={data.previous}
          weekly={data.weekly}
          search={search}
          waiting={manager ? (approvals?.items.length ?? null) : undefined}
          chart={view !== 'alignment'}
          elapsed={elapsedOf(context, data.periodKey)}
        />
      )}
      {view === 'team' ? (
        approvals != null ? (
          <Suspense fallback={<ApprovalsSkeleton />}>
            <Approvals items={approvals.items} search={search} />
          </Suspense>
        ) : (
          // the waiting list couldn't be read: say so in its own place, with the way to read it again, never a silent gap
          <Card as="section" icon="clipboard" heading={GOALS.approvals.title}>
            <PageError>{GOALS.approvals.failed}</PageError>
          </Card>
        )
      ) : null}
      <GoalsCard view={view} data={data} search={search} context={context} onCreate={onCreate} />
    </Dash>
  );
}
