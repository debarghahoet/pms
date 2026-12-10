// The overlays that open from the main page, each tied to a key of its address (`?request=`, `?respond=`, `?new=`). Each is
// its own lazy chunk, loaded the first time its key is in the address, and kept mounted after that so what was typed
// survives a close, as it did before. The first screen carries none of their code (forms, pickers, date input); once it
// has painted, the three chunks are fetched in the background, so the first press opens its overlay at once (rule 21).
import type { WsFeedbackOverview } from '@pms/contracts/api';
import { lazy, type ReactNode, Suspense, useEffect, useState } from 'react';
import { useSearchOverlay } from '../../../shared/overlay.ts';

const loadRequestDrawer = () => import('../detail/RequestDrawer.tsx').then((module) => ({ default: module.RequestDrawer }));
const loadNewRequestDrawer = () => import('../compose/NewRequestDrawer.tsx').then((module) => ({ default: module.NewRequestDrawer }));
const loadGiveDrawer = () => import('../compose/GiveDrawer.tsx').then((module) => ({ default: module.GiveDrawer }));
const loadRespondDrawer = () => import('../respond/RespondDrawer.tsx').then((module) => ({ default: module.RespondDrawer }));
const RequestDrawer = lazy(loadRequestDrawer);
const NewRequestDrawer = lazy(loadNewRequestDrawer);
const GiveDrawer = lazy(loadGiveDrawer);
const RespondDrawer = lazy(loadRespondDrawer);

/** Mounts its children (and loads their code) from the first time `wanted` is true, and keeps them mounted. */
function FromFirstUse({ wanted, children }: { wanted: boolean; children: ReactNode }): ReactNode {
  const [used, setUsed] = useState(wanted);
  if (wanted && !used) setUsed(true); // state adjusted while rendering, not in an effect
  return used ? <Suspense fallback={null}>{children}</Suspense> : null;
}

export function Overlays({ overview }: { overview: WsFeedbackOverview }): ReactNode {
  const request = useSearchOverlay('request');
  const compose = useSearchOverlay('new');
  const respond = useSearchOverlay('respond');
  useEffect(() => {
    // a failed fetch here is retried by the press that needs the chunk, so it is not an error yet
    Promise.all([loadRequestDrawer(), loadNewRequestDrawer(), loadGiveDrawer(), loadRespondDrawer()]).catch(() => undefined);
  }, []);
  return (
    <>
      <FromFirstUse wanted={request.value !== undefined}>
        <RequestDrawer overview={overview} />
      </FromFirstUse>
      <FromFirstUse wanted={respond.value !== undefined}>
        <RespondDrawer overlay={respond} />
      </FromFirstUse>
      <FromFirstUse wanted={compose.value === 'request'}>
        <NewRequestDrawer />
      </FromFirstUse>
      <FromFirstUse wanted={compose.value === 'feedback'}>
        <GiveDrawer />
      </FromFirstUse>
    </>
  );
}
