// My team and a report's page while they load: the routes' `pendingComponent`s (11 §11.4 rule 4). Stubs from the foundation.
import type { ReactNode } from 'react';
import { Page } from '../../shared/layout.tsx';
import { PILOT_TEAM } from './copy.ts';

export function PilotTeamPending(): ReactNode {
  return <Page title={PILOT_TEAM.title} purpose={PILOT_TEAM.purpose} busy />;
}

export function PilotTeamPersonPending(): ReactNode {
  return <Page title={PILOT_TEAM.person.title} purpose={PILOT_TEAM.person.purpose} back={PILOT_TEAM.person.back} busy />;
}
