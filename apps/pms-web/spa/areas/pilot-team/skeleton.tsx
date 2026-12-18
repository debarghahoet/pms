// My team and a report's page while they load: the routes' `pendingComponent`s (11 §11.4 rule 4): the page's own header and boxes, with bars where
// the data's words will be. Imported by ./area.ts, so they are in the eager bundle.
import { SkeletonBar, SummaryRow } from '@pms/ui';
import type { ReactNode } from 'react';
import { Page, SkeletonAction } from '../../shared/layout.tsx';
import { KpiTableCard } from '../kpis/components/KpiTableCard.tsx';
import { TeamCard } from './components.tsx';
import { PILOT_TEAM } from './copy.ts';

export function PilotTeamPending(): ReactNode {
  return (
    <Page title={PILOT_TEAM.title} purpose={PILOT_TEAM.purpose} busy>
      <TeamCard rows={[]} loading />
    </Page>
  );
}

export function PilotTeamPersonPending(): ReactNode {
  const words = PILOT_TEAM.person;
  return (
    <Page title={words.title} purpose={words.purpose} back={words.back} busy actions={<SkeletonAction>{words.assign}</SkeletonAction>}>
      <SummaryRow
        aria-label={words.summary}
        columns={[
          { id: 'role', label: words.role, value: <SkeletonBar width="60%" /> },
          { id: 'team', label: words.team, value: <SkeletonBar width="50%" /> },
        ]}
      />
      <KpiTableCard heading={words.assigned.you} caption={words.assigned.table} who="report" view={null} rows={[]} hrefOf={() => ''} empty="" loading />
      <KpiTableCard heading={words.own.heading} description={words.own.note} caption={words.own.table} who="report" view={null} rows={[]} hrefOf={() => ''} empty="" loading />
    </Page>
  );
}
