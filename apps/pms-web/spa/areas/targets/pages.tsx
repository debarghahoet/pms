// Targets' chunk: My targets (a card for each target) and Team targets (a table of reports' targets), with the figures
// above, the filters in the URL, a target's drawer, and the dialogs that add an entry, set a target and archive one. The data
// comes with the route (its loader); only the drawer, the people list of the form and the dialogs read for themselves.
import type { WsTarget } from '@pms/contracts/api';
import { Button, InlineMessage, Tabs } from '@pms/ui';
import { getRouteApi, useRouter } from '@tanstack/react-router';
import { type CSSProperties, type ReactNode, useState } from 'react';
import { istToday } from '../../format.ts';
import { CardGrid, Page, PageEmpty, PageError } from '../../shared/layout.tsx';
import { useSearchOverlay } from '../../shared/overlay.ts';
import { useViewOnly, viewOnlyProps } from '../../shared/viewAs/index.ts';
import { useWorkspace } from '../../shared/workspace.ts';
import { TargetCard } from './card.tsx';
import { TARGETS } from './copy.ts';
import { TargetDrawer } from './drawer.tsx';
import { ArchiveDialog, CreateTargetDrawer, EntryDialog } from './forms.tsx';
import { headline, matchesPace, takesEntries, targetsHref, type TargetsMode } from './model.ts';
import { PaceBreakdown, TargetFilters, Tiles } from './parts.tsx';
import { TeamTable } from './table.tsx';
import styles from './targets.module.css';

const targetsApi = getRouteApi('/signed-in/targets');

type Entering = { readonly targets: readonly WsTarget[]; readonly initialId?: string | undefined } | null;

export function TargetsPage(): ReactNode {
  const loaded = targetsApi.useLoaderData();
  const search = targetsApi.useSearch();
  const router = useRouter();
  const { session } = useWorkspace();
  const viewOnly = useViewOnly();
  const details = useSearchOverlay('target');
  const [entering, setEntering] = useState<Entering>(null);
  const [creating, setCreating] = useState(false);
  const [archiving, setArchiving] = useState<WsTarget | null>(null);

  const admin = session.capabilities.includes('workspace.admin');
  const manager = admin || session.capabilities.includes('workspace.manager');

  if (loaded.data === null) {
    return (
      <Page title={TARGETS.title}>
        <PageError>{TARGETS.failed}</PageError>
      </Page>
    );
  }

  const { view, scope } = loaded;
  const team = view === 'team';
  const all = loaded.data.items;
  const items = all.filter((target) => matchesPace(target, search.pace));
  // what can take an entry today: active, and its period started
  const today = istToday();
  const enterable = all.filter((target) => takesEntries(target, today));
  const addFor = (target: WsTarget): void => setEntering({ targets: [target], initialId: target.id });
  const edit = (target: WsTarget): void => void router.navigate({ href: targetsHref(search, { target: target.id, do: 'edit' }) });
  const setMode = (mode: TargetsMode | undefined): void => void router.navigate({ href: targetsHref(search, { do: mode }), replace: true });
  const clear = (): void => void router.navigate({ href: targetsHref(search, { pace: undefined, target: undefined, do: undefined }) });

  // The one primary action of the page: add an entry on my targets, set a target on the team's. With nothing to act on it
  // moves into the empty state, so there is never more than one.
  const addEntry = (
    <Button variant="primary" data-tour="targets.primary" onPress={() => setEntering({ targets: enterable, initialId: (enterable.find((target) => target.entryDue) ?? enterable[0])?.id })} {...viewOnlyProps(viewOnly)}>
      {TARGETS.addEntry}
    </Button>
  );
  const setTarget = (
    <Button variant="primary" data-tour="targets.primary" onPress={() => setCreating(true)} {...viewOnlyProps(viewOnly)}>
      {TARGETS.setTarget}
    </Button>
  );
  const headerAction = team ? (all.length > 0 || scope !== 'current' ? setTarget : null) : scope === 'current' && enterable.length > 0 ? addEntry : null;

  const emptyCopy = team
    ? scope === 'past'
      ? TARGETS.team.empty.past
      : scope === 'archived'
        ? TARGETS.team.empty.archived
        : { title: TARGETS.team.empty.title, body: admin ? TARGETS.team.empty.admin : TARGETS.team.empty.body }
    : scope === 'past'
      ? TARGETS.mine.empty.past
      : scope === 'archived'
        ? TARGETS.mine.empty.archived
        : { title: TARGETS.mine.empty.title, body: manager ? `${TARGETS.mine.empty.body} ${TARGETS.mine.empty.team}` : TARGETS.mine.empty.body };
  const emptyAction =
    scope !== 'current' ? null : team ? (
      setTarget
    ) : manager ? (
      <Button variant="primary" data-tour="targets.primary" onPress={() => void router.navigate({ href: targetsHref({}, { view: 'team' }) })}>
        {TARGETS.mine.empty.teamAction}
      </Button>
    ) : null;
  const empty =
    all.length > 0 ? (
      <PageEmpty title={TARGETS.noMatch.title} level={2} action={<Button onPress={clear}>{TARGETS.noMatch.action}</Button>}>
        {TARGETS.noMatch.body}
      </PageEmpty>
    ) : (
      <PageEmpty title={emptyCopy.title} level={2} action={emptyAction}>
        {emptyCopy.body}
      </PageEmpty>
    );

  const content = (
    <div className={styles.stack}>
      {loaded.outOfDate ? <PageError variant="warning" /> : null}
      {scope === 'current' ? <Tiles figures={headline(all)} search={search} /> : null}
      {scope === 'current' ? <PaceBreakdown targets={all} /> : null}
      <div data-tour="targets.views">
        <TargetFilters search={search} departments={loaded.data.departments} showDepartment={team && admin} />
      </div>
      {loaded.data.truncated ? <InlineMessage variant="info">{TARGETS.truncated}</InlineMessage> : null}
      <div data-tour="targets.list">
        {team ? (
          <TeamTable rows={items} search={search} viewOnly={viewOnly} empty={empty} onAddEntry={addFor} onEdit={edit} onArchive={setArchiving} />
        ) : items.length === 0 ? (
          empty
        ) : (
          <CardGrid columns={2} as="list">
            {items.map((target, index) => (
              <li key={target.id} className="motion-rise" style={{ '--index': index } as CSSProperties}>
                <TargetCard target={target} href={targetsHref(search, { target: target.id, do: undefined })} onAddEntry={() => addFor(target)} viewOnly={viewOnly} />
              </li>
            ))}
          </CardGrid>
        )}
      </div>
    </div>
  );

  return (
    <Page title={TARGETS.title} actions={headerAction}>
      {manager ? (
        <Tabs
          aria-label={TARGETS.tabs.label}
          selectedKey={view}
          tabs={[
            { id: 'mine', label: TARGETS.tabs.mine, href: targetsHref({}, {}) },
            { id: 'team', label: TARGETS.tabs.team, href: targetsHref({}, { view: 'team' }) },
          ]}
        >
          {content}
        </Tabs>
      ) : (
        content
      )}
      <TargetDrawer
        id={details.value}
        mode={search.do}
        summary={all.find((target) => target.id === details.value)}
        viewOnly={viewOnly}
        onOpenChange={details.onOpenChange}
        onMode={setMode}
        onArchive={setArchiving}
      />
      {entering ? <EntryDialog targets={entering.targets} initialId={entering.initialId} viewOnly={viewOnly} onClose={() => setEntering(null)} /> : null}
      {creating ? <CreateTargetDrawer viewOnly={viewOnly} onClose={() => setCreating(false)} /> : null}
      {archiving ? <ArchiveDialog target={archiving} viewOnly={viewOnly} onClose={() => setArchiving(null)} /> : null}
    </Page>
  );
}
