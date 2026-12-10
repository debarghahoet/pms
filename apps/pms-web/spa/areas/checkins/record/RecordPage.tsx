// The record's route (09 §3.2 `/check-ins/:recordId`): once shared, SCR-05 (./RecordView.tsx), with the amend drawer over it
// (`?amend=`); a record the viewer may only know exists, its metadata. A draft is written in a drawer over My tasks, so only an admin
// viewing as its author gets here with one, and sees its metadata.
import { useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { CheckinOverlays } from '../../../shared/CheckinOverlays.tsx';
import { recordQuery } from '../queries.ts';
import { MetadataPage } from './MetadataPage.tsx';
import { RecordView } from './RecordView.tsx';

const recordApi = getRouteApi('/signed-in/check-ins/$recordId');

export function RecordPage(): ReactNode {
  const { recordId } = recordApi.useParams();
  const { version } = recordApi.useLoaderData();
  const { api, session } = recordApi.useRouteContext();
  const { data: record } = useSuspenseQuery(recordQuery(api, recordId));
  const me = session.person.id;
  if (record.view === 'metadata' || record.state === 'draft') return <MetadataPage record={record} me={me} />;
  return (
    <>
      <RecordView record={record} version={version} me={me} />
      <CheckinOverlays open="amend" />
    </>
  );
}
