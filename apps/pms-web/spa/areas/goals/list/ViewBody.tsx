// The body of one tab, in the dashboard grid: the filters, the goals in a card of their own (the screen's job, first: ui-standards 5.8), the
// approvals waiting (Team), then the figures and what they show (the quarter by week). Presentational: the page reads the data and hands it down.
import type { WsOkrContext, WsOkrList } from '@pms/contracts/api';
import { Card } from '@pms/ui';
import { type ReactNode, Suspense } from 'react';
import { PageError } from '../../../shared/layout.tsx';
import { periodState } from '../../../shared/period.ts';
import { elapsedPercent } from '../../../shared/status/kpiTone.ts';
import { Dash, DashRow } from '../../_kit/dash.tsx';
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
}

export function ViewBody({ view, search, data, context, approvals, manager }: ViewBodyProps): ReactNode {
  const drafts = view === 'drafts';
  // where the quarter shown stands against today, for the words of every empty line of it (the running quarter while the context is still unknown)
  const state = context === null ? 'current' : periodState(data.periodKey, context.currentPeriodKey);
  return (
    <Dash>
      <Filters search={search} period={data.periodKey} periods={periodKeys(context, data.periodKey)} current={context?.currentPeriodKey} />
      <GoalsCard view={view} data={data} search={search} state={state} />
      {view === 'team' ? (
        approvals != null ? (
          <Suspense fallback={<ApprovalsSkeleton />}>
            <Approvals items={approvals.items} search={search} empty={GOALS.empty.approvals(state, GOALS.period(data.periodKey))} />
          </Suspense>
        ) : (
          // the waiting list couldn't be read: say so in its own place, with the way to read it again, never a silent gap
          <DashRow height="panel" columns="1">
            <Card as="section" fixed icon="clipboard" heading={GOALS.approvals.title}>
              <PageError>{GOALS.approvals.failed}</PageError>
            </Card>
          </DashRow>
        )
      ) : null}
      {drafts ? null : (
        <Overview
          summary={data.summary}
          previous={data.previous}
          weekly={data.weekly}
          search={search}
          waiting={manager ? (approvals?.items.length ?? null) : undefined}
          chart={view !== 'alignment'}
          elapsed={elapsedOf(context, data.periodKey)}
          quarter={{ state, name: GOALS.period(data.periodKey) }}
        />
      )}
    </Dash>
  );
}
