// One view of the list screen: the toolbar, the figures and the list (cards for My targets, a table for Team targets), with
// the one empty state both share. It draws what it is given; the page owns the data and what the actions do.
import type { WsTarget, WsTargetScope } from '@pms/contracts/api';
import { InlineMessage } from '@pms/ui';
import type { ReactNode } from 'react';
import { PageError } from '../../../shared/layout.tsx';
import { TARGETS } from '../copy.ts';
import type { TargetsAccess, TargetsSearch } from '../model.ts';
import type { TargetsData } from '../queries.ts';
import { TargetFilters } from './Filters.tsx';
import { ListEmpty } from './ListEmpty.tsx';
import { commonPeriod, headline, matchesPace } from './listModel.ts';
import styles from './list.module.css';
import { PaceBreakdown } from './PaceBreakdown.tsx';
import { TargetCards } from './TargetCards.tsx';
import { TeamTable } from './TeamTable.tsx';
import { Tiles } from './Tiles.tsx';

/** What the list's targets and rows can start: each opens a dialog or the drawer, which the page owns. */
export interface TargetsActions {
  addEntry: (target: WsTarget) => void;
  edit: (target: WsTarget) => void;
  archive: (target: WsTarget) => void;
  setTarget: () => void;
  openTeam: () => void;
  clearFilters: () => void;
}

export interface TargetsViewProps {
  data: TargetsData;
  /** An earlier read is on the page and the latest one failed. */
  outOfDate: boolean;
  team: boolean;
  scope: WsTargetScope;
  search: TargetsSearch;
  access: TargetsAccess;
  viewOnly: boolean;
  actions: TargetsActions;
}

export function TargetsView({ data, outOfDate, team, scope, search, access, viewOnly, actions }: TargetsViewProps): ReactNode {
  const all = data.items;
  const items = all.filter((target) => matchesPace(target, search.pace));
  const empty = (
    <ListEmpty
      team={team}
      scope={scope}
      hasTargets={all.length > 0}
      access={access}
      viewOnly={viewOnly}
      onAction={(action) => (action === 'setTarget' ? actions.setTarget() : actions.openTeam())}
      onClearFilters={actions.clearFilters}
    />
  );
  // the period every target shares is said once, in the toolbar; with none shared (past and archived), each card says its own
  const common = scope === 'current' ? commonPeriod(all) : null;
  return (
    <div className={styles.stack}>
      {outOfDate ? <PageError variant="warning" /> : null}
      <div data-tour="targets.views">
        <TargetFilters search={search} manager={access.manager} view={team ? 'team' : 'mine'} departments={data.departments} showDepartment={team && access.admin} periodName={common?.label} />
      </div>
      {scope === 'current' ? <Tiles figures={headline(all)} search={search} /> : null}
      {scope === 'current' ? <PaceBreakdown targets={all} /> : null}
      {data.truncated ? <InlineMessage variant="info">{TARGETS.truncated}</InlineMessage> : null}
      <div data-tour="targets.list">
        {team ? (
          <TeamTable rows={items} search={search} viewOnly={viewOnly} empty={empty} onAddEntry={actions.addEntry} onEdit={actions.edit} onArchive={actions.archive} />
        ) : items.length === 0 ? (
          empty
        ) : (
          <TargetCards targets={items} search={search} viewOnly={viewOnly} onAddEntry={actions.addEntry} common={common} />
        )}
      </div>
    </div>
  );
}
