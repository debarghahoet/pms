// My team (`/team`) and a report's page (`/team/$personId`). Stubs from the foundation: the title, the purpose line and an
// empty state. The KPI slice builds the pages.
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page, PageEmpty } from '../../shared/layout.tsx';
import { TeamPersonSelfFeedback } from '../self-feedback/slots/TeamPersonSelfFeedback.tsx';
import { PILOT_TEAM } from './copy.ts';

const personApi = getRouteApi('/signed-in/team/$personId');

export function PilotTeamPage(): ReactNode {
  return (
    <Page title={PILOT_TEAM.title} purpose={PILOT_TEAM.purpose}>
      <PageEmpty title={PILOT_TEAM.empty.title} placeholder={{ kind: 'rows' }} />
    </Page>
  );
}

export function PilotTeamPersonPage(): ReactNode {
  const { personId } = personApi.useParams();
  return (
    <Page title={PILOT_TEAM.person.title} purpose={PILOT_TEAM.person.purpose} back={PILOT_TEAM.person.back}>
      <PageEmpty title={PILOT_TEAM.person.empty.title} placeholder={{ kind: 'rows' }} />
      <TeamPersonSelfFeedback personId={personId} />
    </Page>
  );
}
