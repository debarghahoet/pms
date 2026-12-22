// The Keka import on the org tree (admins only, like the tree): the departments in the pilot beside what an import would do. Keka is read
// only when asked: a check is some twenty of its 50 requests a minute, and the tree is opened far more often than people are imported.
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { DashRow } from '../../_kit/dash.tsx';
import { KEKA_PREVIEW_KEY, kekaChangeQuery, kekaPreviewQuery, useKekaImport } from '../mutations.ts';
import { KekaDepartmentsCard } from './KekaDepartmentsCard.tsx';
import { KekaPreviewCard } from './KekaPreviewCard.tsx';

export function KekaImport(): ReactNode {
  const { api, queryClient } = useWorkspace();
  const viewOnly = useViewOnly();
  // a check made earlier is still on screen when the page comes back
  const [asked, setAsked] = useState(() => queryClient.getQueryData(KEKA_PREVIEW_KEY) !== undefined);
  const preview = useQuery({ ...kekaPreviewQuery(api), enabled: asked && !viewOnly });
  // the result is the write's own, so a check that fails afterwards doesn't take it off the screen
  const importing = useKekaImport();
  // a save or an import leaves the check on screen out of date until the admin presses for another: none is made for them
  const change = useQuery(kekaChangeQuery).data;
  const outdated = preview.data !== undefined && change != null && change.against === preview.dataUpdatedAt ? change : null;
  const check = (): void => {
    importing.reset(); // an earlier result would sit beside a check that already counts it
    if (asked) void preview.refetch();
    else setAsked(true);
  };

  return (
    <DashRow height="chart" columns="1-2">
      <KekaDepartmentsCard report={preview.data} savedScope={outdated?.scope} isReading={preview.isFetching} viewOnly={viewOnly} onSave={() => importing.reset()} />
      <KekaPreviewCard preview={preview} outdated={outdated} importing={importing} viewOnly={viewOnly} onCheck={check} />
    </DashRow>
  );
}
