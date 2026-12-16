// The goals of a tab in a card of the panel row's height: its table (or the alignment tree, or the designed empty state), with the
// header row fixed and the rows scrolling inside it. The card's menu downloads what is listed as CSV; on My goals its foot says
// how much of the 100 weight is assigned.
import type { WsOkrList, WsOkrObjectiveSummary } from '@pms/contracts/api';
import { Card, Link } from '@pms/ui';
import type { ReactNode } from 'react';
import { DashRow } from '../../_kit/dash.tsx';
import { usePaged } from '../../_kit/paging.tsx';
import { downloadCsv } from '../../_kit/csv.ts';
import { formatDate } from '../../../format.ts';
import type { PeriodState } from '../../../shared/period.ts';
import { GOALS, type GoalsView } from '../copy.ts';
import { goalsHref, type GoalsSearch } from '../model.ts';
import { EmptyGoals } from './EmptyGoals.tsx';
import { GoalsList } from './GoalsList.tsx';
import styles from './list.module.css';

export interface GoalsCardProps {
  view: GoalsView;
  data: WsOkrList;
  search: GoalsSearch;
  /** Where the quarter shown stands against today (the running one when it is not known yet). */
  state?: PeriodState;
}

const T = GOALS.table;

/** The rows of the CSV: what the table shows, one goal a row. */
function csvRows(items: readonly WsOkrObjectiveSummary[]): (string | number)[][] {
  return [
    [GOALS.columns.goal, GOALS.columns.owner, T.level, GOALS.columns.progress, GOALS.columns.status, GOALS.columns.weight, GOALS.columns.updated],
    ...items.map((goal) => [goal.title, goal.owner.displayName, GOALS.levels[goal.level], goal.progress, GOALS.statuses[goal.status], goal.weight, formatDate(goal.updatedAt.slice(0, 10))]),
  ];
}

/** Rows to a page: ten, the standard's page of a table (ui-standards 4, "Table"). The card keeps its row's height, so what does not fit under its header scrolls in the card, with the range counted at its foot ("1–10 of 37"). */
export const GOALS_PAGE = 10;

/**
 * What the foot of My goals says about weight: the part of the 100 the person's own goals take, or nothing. Weights belong to individual goals, so someone
 * whose own goals are all company or department goals (a leadership member) has no weight to speak of, and the line is left out.
 */
export function weightShown(view: GoalsView, data: Pick<WsOkrList, 'summary' | 'items'>): number | null {
  if (view !== 'mine') return null;
  const total = data.summary.weightTotal;
  if (total === null) return null;
  return total > 0 || data.items.some((item) => item.level === 'individual') ? total : null;
}

export function GoalsCard({ view, data, search, state = 'current' }: GoalsCardProps): ReactNode {
  const weight = weightShown(view, data);
  // the table pages; the alignment tree is one hierarchy and scrolls inside the card
  const paged = usePaged(data.items, view === 'alignment' ? Math.max(1, data.items.length) : GOALS_PAGE, `${view}|${data.periodKey}|${search.status ?? ''}`);
  if (data.items.length === 0) {
    return (
      <DashRow height="chart" columns="1" tour="goals.list">
        <EmptyGoals view={view} heading={T.heading[view]} period={data.periodKey} state={state} search={search} filteredOut={search.status !== undefined && data.summary.total > 0} />
      </DashRow>
    );
  }
  return (
    <DashRow height="chart" columns="1" tour="goals.list">
      <Card
        as="section"
        fixed
        icon="goal"
        heading={T.heading[view]}
        more={{ label: T.more, items: [{ id: 'csv', label: T.download, onAction: () => downloadCsv(T.file(view, data.periodKey), csvRows(data.items)) }] }}
        {...(weight === null && paged.pager === null
          ? {}
          : {
              footer: (
                <>
                  {weight === null ? null : (
                    <span className={styles.footNote}>
                      <span>{T.weight(weight)}</span>
                      <Link variant="standalone" href={goalsHref(search, { view: 'drafts', status: undefined, objective: undefined, new: undefined, parent: undefined })}>
                        {GOALS.tiles.reviewDrafts}
                      </Link>
                    </span>
                  )}
                  {paged.pager}
                </>
              ),
            })}
      >
        <div className={styles.listBody}>
          <GoalsList view={view} items={paged.rows} search={search} truncated={data.truncated} />
        </div>
      </Card>
    </DashRow>
  );
}
