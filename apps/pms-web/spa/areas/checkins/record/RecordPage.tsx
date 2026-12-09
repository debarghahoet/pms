// The record's route (09 §3.2 `/check-ins/:recordId`): the author's draft in the editor (SCR-04), which becomes SCR-05 in
// place on submit; once shared, SCR-05 (./RecordView.tsx); a record the viewer may only know exists, its metadata.
import { useSuspenseQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { type ReactNode, Suspense, useState } from 'react';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { CheckinPending } from '../skeleton.tsx';
import { recordQuery } from '../queries.ts';
import { MetadataPage } from './MetadataPage.tsx';
import { RecordView } from './RecordView.tsx';
import { Editor } from './lazyEditor.ts';

const recordApi = getRouteApi('/signed-in/check-ins/$recordId');

export function RecordPage(): ReactNode {
  const { recordId } = recordApi.useParams();
  const { version } = recordApi.useLoaderData();
  const { api, session } = recordApi.useRouteContext();
  const { data: record } = useSuspenseQuery(recordQuery(api, recordId));
  const [shared, setShared] = useState(false);
  const viewOnly = useViewOnly();
  const me = session.person.id;
  if (record.view === 'metadata') return <MetadataPage record={record} me={me} />;
  if (record.state === 'draft') {
    // a draft is its author's private writing, and the editor saves as they type: an admin viewing as them sees neither
    if (viewOnly) return <MetadataPage record={record} me={me} />;
    return (
      <Suspense fallback={<CheckinPending />}>
        <Editor key={record.id} record={record} onShared={() => setShared(true)} />
      </Suspense>
    );
  }
  return <RecordView record={record} version={version} me={me} arrivedBySubmit={shared} />;
}
