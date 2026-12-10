// The tables' columns without their cells: the loaded table adds them, the skeleton leaves them empty, so both stand in the same
// boxes. Eager (the skeleton imports it), so it holds nothing but the columns. Text, chip and date columns come first and the
// numbers that compare down a column at the right end (ui-standards, Table), so the order differs from the wireframe's.
import type { WsTeamMember, WsTeamPerson } from '@pms/contracts/api';
import type { DataTableColumn } from '@pms/ui';
import { PERSON, TEAM } from './copy.ts';

type Cell<T> = Omit<DataTableColumn<T>, 'cell'>;

const P = TEAM.people.columns;

/** The people table: who, when they last met you, their review, what needs a look, then their goal progress and targets. */
export const PEOPLE_COLUMNS: readonly Cell<WsTeamMember>[] = [
  { id: 'person', header: P.person, width: '23%' },
  // the date column and the attention column have a width that fits their widest value and their header, so nothing in them fades
  { id: 'lastOneOnOne', header: P.lastOneOnOne, width: '7rem' },
  { id: 'review', header: P.review, width: '19%' },
  { id: 'attention', header: P.attention, width: '6rem' },
  { id: 'progress', header: P.progress, width: '19%', align: 'end' },
  { id: 'targets', header: P.targets, width: '9%', align: 'end' },
];

type GoalRow = WsTeamPerson['goals']['items'][number];
type TargetRow = WsTeamPerson['targets']['items'][number];

const G = PERSON.cards.goals.columns;
const T = PERSON.cards.targets.columns;

/** A person's goals: the goal, its status, then its progress. */
export const GOAL_COLUMNS: readonly Cell<GoalRow>[] = [
  { id: 'goal', header: G.goal, width: '48%' }, // a goal's name is the longest cell: a usual one fits whole, a longer one fades
  { id: 'status', header: G.status, width: '22%' },
  { id: 'progress', header: G.progress, width: '30%', align: 'end' },
];

/** A person's targets: the target, its pace, then its achievement. */
export const TARGET_COLUMNS: readonly Cell<TargetRow>[] = [
  { id: 'target', header: T.target, width: '36%' },
  { id: 'pace', header: T.pace, width: '26%' },
  { id: 'achievement', header: T.achievement, width: '38%', align: 'end' },
];
