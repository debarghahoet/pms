// My team (`/team`): the viewer's direct reports, with the check-ins written and the ratings to give; and a report's page
// (`/team/$personId`): who they are, the KPIs assigned by their manager and their own, with the drawer to read, rate and edit each.
import type { PilotKpiView, PilotTeam } from '@pms/contracts/api';
import { Button, SummaryRow } from '@pms/ui';
import { useQuery } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page, PageError } from '../../shared/layout.tsx';
import type { Loaded } from '../../shared/load.ts';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useOverlayTarget } from '../../shared/useOverlayTarget.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { KpiDrawer } from '../kpis/components/KpiDrawer.tsx';
import { KpiFormDrawer } from '../kpis/components/KpiFormDrawer.tsx';
import { KpiTableCard } from '../kpis/components/KpiTableCard.tsx';
import { allKpis, type KpisSearch } from '../kpis/model.ts';
import { TeamPersonSelfFeedback } from '../self-feedback/slots/TeamPersonSelfFeedback.tsx';
import { TeamCard } from './components.tsx';
import { PILOT_TEAM } from './copy.ts';
import { personTeamQuery } from './queries.ts';

// The registered route tree types `/team` as the full product's My team (router.tsx: the pilot's has the same paths), so the pilot's own loader
// data and search are typed here, where they are read.
const teamApi = getRouteApi('/signed-in/team') as unknown as { useLoaderData: () => Loaded<PilotTeam> };
const personApi = getRouteApi('/signed-in/team/$personId') as unknown as {
  useLoaderData: () => Loaded<PilotKpiView>;
  useParams: () => { personId: string };
  useSearch: () => KpisSearch;
};

export function PilotTeamPage(): ReactNode {
  const { data, outOfDate } = teamApi.useLoaderData();
  if (data === null) {
    return (
      <Page title={PILOT_TEAM.title} purpose={PILOT_TEAM.purpose}>
        <PageError>{PILOT_TEAM.failed}</PageError>
      </Page>
    );
  }
  return (
    <Page title={PILOT_TEAM.title} purpose={PILOT_TEAM.purpose}>
      {outOfDate ? <PageError variant="warning" /> : null}
      <TeamCard rows={data.people} />
    </Page>
  );
}

export function PilotTeamPersonPage(): ReactNode {
  const { data, outOfDate } = personApi.useLoaderData();
  const { personId } = personApi.useParams();
  const search = personApi.useSearch();
  const router = useRouter();
  const viewOnly = useViewOnly();
  const kpi = useSearchOverlay('kpi');
  const edit = useSearchOverlay('edit');
  const add = useSearchOverlay('add');
  const kpis = data === null ? [] : allKpis(data);
  const opened = useOverlayTarget(kpis.find((k) => k.id === search.kpi && search.edit === undefined && search.add === undefined) ?? null);
  const editing = useOverlayTarget(kpis.find((k) => k.id === search.edit && search.add === undefined) ?? null);
  const goEdit = (id: string): void => void router.navigate({ to: '.', search: (prev: Record<string, unknown>) => ({ ...prev, kpi: undefined, edit: id }) });
  const { api } = useWorkspace();
  const team = useQuery(personTeamQuery(api, personId));

  if (data === null) {
    return (
      <Page title={PILOT_TEAM.person.title} purpose={PILOT_TEAM.person.purpose} back={PILOT_TEAM.person.back}>
        <PageError>{PILOT_TEAM.person.failed}</PageError>
      </Page>
    );
  }
  const words = PILOT_TEAM.person;
  const hrefOf = (id: string): string => `/team/${personId}?kpi=${id}`;
  // Back up the line: to My team from one's own report, else to the manager of the person, whom the viewer manages or is an admin over
  const above = team.data?.reportsTo ?? null;
  const back = data.canAssign || data.isSelf || above === null ? words.back : { href: `/team/${above.id}`, label: above.displayName };
  const reports = team.data?.people ?? [];
  return (
    <Page
      title={data.person.displayName}
      purpose={words.purpose}
      back={back}
      actions={
        data.canAssign ? (
          <Button variant="primary" onPress={() => add.open('1')} {...viewOnlyProps(viewOnly)}>
            {words.assign}
          </Button>
        ) : null
      }
    >
      {outOfDate ? <PageError variant="warning" /> : null}
      <SummaryRow
        aria-label={words.summary}
        columns={[
          { id: 'role', label: words.role, value: data.person.designation ?? words.noValue },
          { id: 'team', label: words.team, value: data.person.department?.name ?? words.noValue },
        ]}
      />
      {team.isError ? <PageError variant="warning">{words.theirTeam.failed}</PageError> : null}
      {reports.length > 0 ? <TeamCard rows={reports} words={words.theirTeam} /> : null}
      <KpiTableCard
        heading={data.canAssign ? words.assigned.you : words.assigned.other}
        caption={words.assigned.table}
        who="report"
        view={data}
        rows={data.assigned}
        hrefOf={(row) => hrefOf(row.id)}
        empty={words.emptyAssigned}
      />
      <KpiTableCard heading={words.own.heading} description={words.own.note} caption={words.own.table} who="report" view={data} rows={data.own} hrefOf={(row) => hrefOf(row.id)} empty={words.emptyOwn} />
      <TeamPersonSelfFeedback personId={personId} />
      <KpiDrawer kpi={opened.shown} view={data} isOpen={opened.open} onOpenChange={kpi.onOpenChange} onEdit={goEdit} />
      {data.canAssign ? (
        <KpiFormDrawer mode={{ kind: 'assign', personId: data.person.id, personName: data.person.displayName }} defaultPeriod={data.defaultPeriod} defaultCheckin={data.defaultCheckin} isOpen={search.add === '1'} onClose={add.close} />
      ) : null}
      {editing.shown === undefined ? null : <KpiFormDrawer key={editing.key} mode={{ kind: 'edit', kpi: editing.shown }} defaultPeriod={data.defaultPeriod} defaultCheckin={data.defaultCheckin} isOpen={editing.open} onClose={edit.close} />}
    </Page>
  );
}

