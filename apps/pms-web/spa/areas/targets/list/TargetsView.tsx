// One view of the list screen: the toolbar, the list (cards for My targets, a table for Team targets) and the figures after it, with
// the one empty state both share. It draws what it is given; the page owns the data and what the actions do.
import type { WsTarget, WsTargetScope } from '@pms/contracts/api';
import { Card, InlineMessage } from '@pms/ui';
import type { ReactNode } from 'react';
import { DashRow } from '../../_kit/dash.tsx';
import { usePaged } from '../../_kit/paging.tsx';
import { istToday } from '../../../format.ts';
import { PageError } from '../../../shared/layout.tsx';
import { periodState } from '../../../shared/period.ts';
import { TARGETS } from '../copy.ts';
import { isQuarter, overlapsQuarter, quarterLabel, quarterOf, type TargetsAccess, type TargetsSearch } from '../model.ts';
import type { TargetsData } from '../queries.ts';
import { TargetFilters } from './Filters.tsx';
import { ListEmpty, listEmptyLine } from './ListEmpty.tsx';
import { headline, matchesPace } from './listModel.ts';
import styles from './list.module.css';
import { TargetCards } from './TargetCards.tsx';
import { TeamTable } from './TeamTable.tsx';
import { Tiles } from './Tiles.tsx';

/** What the list's targets and rows can start: each opens a dialog or the drawer, which the page owns. */
export interface TargetsActions {
  addEntry: (target: WsTarget) => void;
  edit: (target: WsTarget) => void;
  archive: (target: WsTarget) => void;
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
  // the quarter in the toolbar narrows the read: the targets whose period shares a day with it
  const today = istToday();
  const currentPeriod = quarterOf(today);
  const period = search.period ?? currentPeriod;
  const all = data.items.filter((target) => overlapsQuarter(target, period));
  const items = all.filter((target) => matchesPace(target, search.pace));
  const state = periodState(period, currentPeriod);
  const emptyProps = { team, scope, state, quarter: quarterLabel(period), hasTargets: all.length > 0, access, onOpenTeam: actions.openTeam, onClearFilters: actions.clearFilters };
  const line = listEmptyLine(emptyProps);
  // a team's table pages by ten rows, My targets by eight cards: the page never grows with the number of targets
  const paged = usePaged(items, team ? 10 : 8, `${team}|${scope}|${period}|${search.pace ?? ''}|${search.dept ?? ''}`);
  // the quarter is said once, by the picker in the toolbar; a card says its own period only when it is not that quarter
  return (
    <div className={styles.stack}>
      {outOfDate ? <PageError variant="warning" /> : null}
      <div data-tour="targets.views">
        <TargetFilters search={search} manager={access.manager} view={team ? 'team' : 'mine'} departments={data.departments} showDepartment={team && access.admin} period={period} currentPeriod={currentPeriod} today={today} />
      </div>
      {data.truncated ? <InlineMessage variant="info">{TARGETS.truncated}</InlineMessage> : null}
      {team ? (
        // the table is a card of the chart row's height: what does not fit scrolls inside it and the pager sits in its foot, so the card never grows
        <DashRow height="chart" columns="1" tour="targets.list">
          <Card as="section" fixed icon="users" heading={TARGETS.team.heading} footer={paged.pager}>
            <TeamTable rows={paged.rows} search={search} viewOnly={viewOnly} isPeriod={(target) => isQuarter(target, period)} empty={{ message: line.message, ...(line.action === null ? {} : { action: line.action }) }} onAddEntry={actions.addEntry} onEdit={actions.edit} onArchive={actions.archive} />
          </Card>
        </DashRow>
      ) : (
        <div data-tour="targets.list">
          {items.length === 0 ? <ListEmpty {...emptyProps} /> : <TargetCards targets={paged.rows} search={search} viewOnly={viewOnly} onAddEntry={actions.addEntry} isPeriod={(target) => isQuarter(target, period)} />}
          {paged.foot}
        </div>
      )}
      {/* the figures come after the list, which is the screen's job (ui-standards 5.8) */}
      {scope === 'current' ? <Tiles figures={headline(all)} search={search} state={state} quarter={quarterLabel(period)} /> : null}
    </div>
  );
}
