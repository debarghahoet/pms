// @vitest-environment happy-dom
// ui-standards, Table: numeric columns are right-aligned and go last, after every text, chip and date column (only an actions
// column may follow). This walks every column definition the SPA builds without rendering (a table whose columns are built inside
// its component is checked by DataTable itself, which throws under test, so the area's page tests render it and fail).
import { columnOrderViolations } from '@pms/ui';
import { describe, expect, it } from 'vitest';
import { columnsFor, APPROVAL_COLUMNS } from './goals/list/columns.ts';
import { PEOPLE_COLUMN_SPECS } from './insights/components/people/columnSpecs.ts';
import { actionColumns, meetingColumns } from './one-on-ones/list/columns.tsx';
import { departmentColumns } from './people/departments/columns.tsx';
import { adminColumns } from './people/list/adminColumns.tsx';
import { DIRECTORY_COLUMNS } from './people/list/directoryColumns.tsx';
import { CYCLE_COLUMNS, TEAM_COLUMNS } from './reviews/columns.ts';
import { TEAM_COLUMNS as TARGET_TEAM_COLUMNS } from './targets/list/teamColumns.ts';

const none = (): void => undefined;

const TABLES: Record<string, readonly { id: string; align?: 'start' | 'end' | undefined; hideHeader?: boolean | undefined }[]> = {
  'goals: my goals': columnsFor('mine'),
  'goals: drafts': columnsFor('drafts'),
  'goals: team': columnsFor('team'),
  'goals: company': columnsFor('company'),
  'goals: approvals': APPROVAL_COLUMNS,
  'insights: people': PEOPLE_COLUMN_SPECS,
  'one-on-ones: my meetings': meetingColumns('mine', '2026-12-09', 'me'),
  'one-on-ones: everyone': meetingColumns('everyone', '2026-12-09', 'me'),
  'one-on-ones: action items': actionColumns({ today: '2026-12-09', me: 'me', viewOnly: false, isDone: () => false, onTick: none }),
  'people: departments': departmentColumns({ peopleHref: () => '', onEdit: none, writeProps: {} }),
  'people: admin': adminColumns({ actions: {} as never, selfId: 'me', firstId: undefined }),
  'people: directory': DIRECTORY_COLUMNS,
  'reviews: team': TEAM_COLUMNS,
  'reviews: cycles': CYCLE_COLUMNS,
  'targets: team': TARGET_TEAM_COLUMNS,
};

/** The columns that draw a meter or a share (a bar to compare down the column): they go with the numbers, after every text, chip and date column. */
const METER_IDS: ReadonlySet<string> = new Set(['progress', 'achievement', 'meter', 'share']);

/** The columns that follow a meter column and are not numbers or actions: a chip, a date or text placed after a bar. */
export function meterViolations(columns: readonly { id: string; align?: 'start' | 'end' | undefined; hideHeader?: boolean | undefined }[]): string[] {
  const first = columns.findIndex((column) => METER_IDS.has(column.id));
  if (first < 0) return [];
  return columns.slice(first).filter((column) => !METER_IDS.has(column.id) && column.align !== 'end' && column.hideHeader !== true).map((column) => `${column.id} follows the meter column`);
}

describe('Every table puts its numeric columns last', () => {
  for (const [name, columns] of Object.entries(TABLES)) {
    it(name, () => {
      expect(columnOrderViolations(columns)).toEqual([]);
      expect(meterViolations(columns)).toEqual([]);
    });
  }

  it('catches a meter placed before a chip or a date, and lets one sit with the numbers', () => {
    const bad = [{ id: 'goal' }, { id: 'progress' }, { id: 'status' }, { id: 'updated' }, { id: 'weight', align: 'end' as const }];
    expect(meterViolations(bad)).toEqual(['status follows the meter column', 'updated follows the meter column']);
    const good = [{ id: 'goal' }, { id: 'status' }, { id: 'updated' }, { id: 'progress', align: 'end' as const }, { id: 'weight', align: 'end' as const }];
    expect(meterViolations(good)).toEqual([]);
  });

  it('the Goals tables read Goal, Status, Updated, Progress, Weight (an owner after the goal on the team and the levels)', () => {
    expect(columnsFor('mine').map((column) => column.id)).toEqual(['goal', 'status', 'updated', 'progress', 'weight']);
    expect(columnsFor('team').map((column) => column.id)).toEqual(['goal', 'owner', 'status', 'updated', 'progress', 'weight']);
    expect(columnsFor('company').map((column) => column.id)).toEqual(['goal', 'owner', 'status', 'updated', 'progress']);
  });

  it('the Goals drafts table reads Goal, Stage, Updated, Weight', () => {
    expect(columnsFor('drafts').map((column) => column.id)).toEqual(['goal', 'stage', 'updated', 'weight']);
  });
});
