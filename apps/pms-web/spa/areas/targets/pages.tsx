// Targets' chunk: the page, which reads the route's data (its loader), owns what the actions do, and composes the view (My
// targets or Team targets, in ./list, with its toolbar) and the overlays (./overlays, a chunk of their own). Only the drawer, the
// people list of the form and the dialogs read for themselves, when they open.
import { getRouteApi, useRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { istToday } from '../../format.ts';
import { Page, PageError } from '../../shared/layout.tsx';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useViewOnly } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { TARGETS } from './copy.ts';
import { PrimaryAction } from './list/PrimaryAction.tsx';
import { headerAction } from './list/listModel.ts';
import { type TargetsActions, TargetsView } from './list/TargetsView.tsx';
import { overlapsQuarter, quarterOf, takesEntries, targetsAccess, targetsHref, type TargetsMode } from './model.ts';
import { OverlayBoundary } from './overlays/OverlayBoundary.tsx';
import { useOverlays } from './overlays/useOverlays.ts';

const targetsApi = getRouteApi('/signed-in/targets');

export function TargetsPage(): ReactNode {
  const loaded = targetsApi.useLoaderData();
  const search = targetsApi.useSearch();
  const router = useRouter();
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const details = useSearchOverlay('target');
  const overlays = useOverlays();
  const access = targetsAccess(session.capabilities);

  if (loaded.data === null) {
    // the header keeps its one action when the read failed: setting a target needs nothing from the list
    const failedTeam = loaded.view === 'team';
    return (
      <Page title={TARGETS.title} purpose={TARGETS.purpose(failedTeam, loaded.scope === 'archived')} actions={failedTeam ? <PrimaryAction action="setTarget" viewOnly={viewOnly} onPress={overlays.openCreate} /> : null}>
        <PageError>{TARGETS.failed}</PageError>
      </Page>
    );
  }

  const { view, scope, data } = loaded;
  const team = view === 'team';
  // what can take an entry today: active, and its period started
  const today = istToday();
  // only the quarter shown: the live targets of every quarter are read (a target's period is free), the page narrows them
  const period = search.period ?? quarterOf(today);
  const inQuarter = data.items.filter((target) => overlapsQuarter(target, period));
  const enterable = inQuarter.filter((target) => takesEntries(target, today));
  const go = (href: string, replace = false): void => void router.navigate({ href, ...(replace ? { replace } : {}) });

  const actions: TargetsActions = {
    addEntry: (target) => overlays.openEntry({ targets: [target], initialId: target.id }),
    edit: (target) => go(targetsHref(search, { target: target.id, do: 'edit' })),
    archive: overlays.openArchive,
    openTeam: () => go(targetsHref({}, { view: 'team' })),
    clearFilters: () => go(targetsHref(search, { pace: undefined, period: undefined, target: undefined, do: undefined })),
  };
  const setMode = (mode: TargetsMode | undefined): void => go(targetsHref(search, { do: mode }), true);

  const action = headerAction({ team, scope, enterable: enterable.length });
  const press = (): void => {
    if (action === 'setTarget') overlays.openCreate();
    else overlays.openEntry({ targets: enterable, initialId: (enterable.find((target) => target.entryDue) ?? enterable[0])?.id });
  };

  return (
    <Page title={TARGETS.title} purpose={TARGETS.purpose(team, scope === 'archived')} actions={action === null ? null : <PrimaryAction action={action} viewOnly={viewOnly} onPress={press} />}>
      <TargetsView data={data} outOfDate={loaded.outOfDate} team={team} scope={scope} search={search} access={access} viewOnly={viewOnly} actions={actions} />
      <OverlayBoundary
        overlays={overlays}
        targetId={details.value}
        mode={search.do}
        summary={data.items.find((target) => target.id === details.value)}
        viewOnly={viewOnly}
        onDrawerOpenChange={details.onOpenChange}
        onMode={setMode}
      />
    </Page>
  );
}
