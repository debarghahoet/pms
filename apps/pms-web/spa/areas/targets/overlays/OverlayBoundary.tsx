// The lazy boundary of the targets page's overlays. The drawer, the forms and the dialogs are most of the area's code and are
// opened by a press, so they are their own chunk: the page asks for it as soon as it has painted (so a press finds it there),
// and mounts the overlays the first time one is wanted, and keeps them mounted so a drawer can slide away.
import { lazy, type ReactNode, Suspense, useEffect, useState } from 'react';
import type { OverlaySetProps } from './OverlaySet.tsx';

let loading: Promise<typeof import('./OverlaySet.tsx')> | undefined;
/** One import for the preload and the lazy component; a failed one is forgotten, so the next press tries again. */
const loadOverlays = (): Promise<typeof import('./OverlaySet.tsx')> => {
  loading ??= import('./OverlaySet.tsx').catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
  return loading;
};
const LazyOverlaySet = lazy(async () => ({ default: (await loadOverlays()).OverlaySet }));

export function OverlayBoundary(props: OverlaySetProps): ReactNode {
  const { overlays, targetId } = props;
  const wanted = targetId !== undefined || overlays.entering !== null || overlays.creating || overlays.archiving !== null;
  const [mounted, setMounted] = useState(wanted);
  if (wanted && !mounted) setMounted(true);
  useEffect(() => {
    void loadOverlays().catch(() => undefined);
  }, []);
  return mounted ? (
    <Suspense fallback={null}>
      <LazyOverlaySet {...props} />
    </Suspense>
  ) : null;
}
