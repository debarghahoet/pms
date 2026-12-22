// The Keka import on the org tree (admins only, like the tree): the departments in the pilot beside what an import would do. Keka is read
// only when asked: a check is some twenty of its 50 requests a minute, and the tree is opened far more often than people are imported.
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { useViewOnly } from '../../../shared/viewAs/index.ts';
import { useWorkspace } from '../../../shared/workspace.ts';
import { DashRow } from '../../_kit/dash.tsx';
import { KEKA_PREVIEW_KEY, kekaPreviewQuery, useKekaImport } from '../mutations.ts';
import { KekaDepartmentsCard } from './KekaDepartmentsCard.tsx';
import { KekaPreviewCard } from './KekaPreviewCard.tsx';

export function KekaImport(): ReactNode {
  const { api, queryClient } = useWorkspace();
  const viewOnly = useViewOnly();
  // a check made earlier is still on screen when the page comes back, and is read again after a save or an import
  const [asked, setAsked] = useState(() => queryClient.getQueryData(KEKA_PREVIEW_KEY) !== undefined);
  const preview = useQuery({ ...kekaPreviewQuery(api), enabled: asked && !viewOnly });
  // the result is the write's own, so a check that fails afterwards doesn't take it off the screen
  const importing = useKekaImport();
  const check = (): void => {
    if (asked) void preview.refetch();
    else setAsked(true);
  };

  return (
    <DashRow height="chart" columns="1-2">
      <KekaDepartmentsCard report={preview.data} isReading={preview.isFetching} viewOnly={viewOnly} />
      <KekaPreviewCard preview={preview} importing={importing} viewOnly={viewOnly} onCheck={check} />
    </DashRow>
  );
}
