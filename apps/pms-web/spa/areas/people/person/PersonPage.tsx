// A person's own page (`/people/<id>`): their details in a card, and for an admin the state in the header and the
// actions beside it. The person comes with the route's loader, and an admin's row with it, so nothing arrives later and
// pushes the page down.
import { useQuery } from '@tanstack/react-query';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { Page, PageError } from '../../../shared/layout.tsx';
import { useWorkspace } from '../../../shared/workspace.ts';
import { usePersonActions } from '../actions/usePersonActions.tsx';
import { PEOPLE } from '../copy.ts';
import { personAdminQuery } from '../queries.ts';
import { PageActions } from './PageActions.tsx';
import { PersonPageBody } from './PersonPageBody.tsx';

const personApi = getRouteApi('/signed-in/people/$id');

export function PersonPage(): ReactNode {
  const { data, outOfDate } = personApi.useLoaderData();
  const { id } = personApi.useParams();
  const router = useRouter();
  const { api, session } = useWorkspace();
  const admin = session.capabilities.includes('workspace.admin');
  const adminRead = useQuery({ ...personAdminQuery(api, id), enabled: admin && data !== null });
  const row = adminRead.data?.person;
  const edit = (target: string): void => void router.navigate({ to: '/people', search: { view: 'admin', edit: target } });
  const actions = usePersonActions({ onEdit: edit });

  if (data === null) {
    return (
      <Page title={PEOPLE.details.title} purpose={PEOPLE.details.purpose} back={PEOPLE.details.page.back}>
        <PageError>{PEOPLE.details.failed}</PageError>
      </Page>
    );
  }
  return (
    <Page
      title={data.person.displayName}
      purpose={PEOPLE.details.purpose}
      back={PEOPLE.details.page.back}
      actions={admin && row !== undefined ? <PageActions row={row} actions={actions} onEdit={edit} /> : null}
    >
      {outOfDate ? <PageError variant="warning" /> : null}
      <PersonPageBody data={data} admin={admin ? (row ?? null) : undefined} hrefOf={(target) => `/people/${target}`} />
      {actions.dialogs}
    </Page>
  );
}
