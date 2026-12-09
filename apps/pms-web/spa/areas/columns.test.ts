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

describe('Every table puts its numeric columns last', () => {
  for (const [name, columns] of Object.entries(TABLES)) {
    it(name, () => {
      expect(columnOrderViolations(columns)).toEqual([]);
    });
  }

  it('the Goals drafts table reads Goal, Stage, Updated, Weight', () => {
    expect(columnsFor('drafts').map((column) => column.id)).toEqual(['goal', 'stage', 'updated', 'weight']);
  });
});
