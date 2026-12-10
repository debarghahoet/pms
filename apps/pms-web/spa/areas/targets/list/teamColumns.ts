// The team table's columns, without their cells: the loaded table adds them, the skeleton leaves them empty. Apart from the
// table so the skeleton (eager) does not pull the table's menu and cells in with it.
import { TARGETS } from '../copy.ts';

export const TEAM_COLUMNS = [
  { id: 'person', header: TARGETS.team.columns.person, width: '20%' },
  { id: 'target', header: TARGETS.team.columns.target, width: '17%' },
  { id: 'status', header: TARGETS.team.columns.status, width: '13%' },
  { id: 'last', header: TARGETS.team.columns.last, width: '11%' },
  // the achievement meter and the figures compare down the column: at the right end, after every chip and date
  { id: 'achievement', header: TARGETS.team.columns.achievement, width: '12%', align: 'end' },
  { id: 'actual', header: TARGETS.team.columns.actual, width: '13%', align: 'end' },
  { id: 'actions', header: TARGETS.team.columns.actions, width: '14%', align: 'end', hideHeader: true },
] as const;
