// @vitest-environment happy-dom
// One look for the same item (O-02): Home's "Needs your attention", My tasks' "Open tasks" and My team's attention list draw a task with the one shared
// row: a module glyph (amber when due soon, red when late), a 14 title over a 12 meta line, and a chevron, with no status circle and no second affordance.
import type { WsHomeAttention } from '@pms/contracts/api';
import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement as h } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { AttentionItem as HomeItem } from '../../areas/home/components/attention/AttentionItem.tsx';
import { attentionRows } from '../../areas/home/model.ts';
import { attentionRow as taskRowOf } from '../../areas/tasks/attention.ts';
import { TaskRow as TasksItem } from '../../areas/tasks/components/TaskRow.tsx';
import { AttentionItem as TeamItem } from '../../areas/team/components/AttentionItem.tsx';
import { TASK_GLYPH } from './glyphs.ts';

afterEach(cleanup);

const TODAY = '2026-12-14';
const ITEMS: readonly WsHomeAttention[] = [
  { kind: 'assessments_waiting', id: null, count: 2, dueOn: '2026-12-11', title: null, detail: null },
  { kind: 'approvals_waiting', id: null, count: 3, dueOn: null, title: null, detail: null },
  { kind: 'feedback_to_give', id: '6b1d0f4e-2a3c-4b5d-8e9f-0a1b2c3d4e5f', count: 1, dueOn: '2026-12-15', title: 'Feedback for Tech Engineer 07', detail: null },
];

/** The row's markup, with the ids and descriptions a screen reader gets stripped, so only what is drawn is compared. */
const drawn = (): string =>
  (document.querySelector('li') as HTMLElement).outerHTML.replace(/ aria-describedby="[^"]*"/g, '').replace(/<span id="[^"]*" hidden="">[^<]*<\/span>/g, '').replace(/ id="[^"]*"/g, '');

describe('the same item is one look on Home and in My tasks', () => {
  it('draws Home\'s row and the task\'s row with the same boxes: a module glyph, two lines and a chevron', () => {
    for (const item of ITEMS) {
      const home = attentionRows([item], [], TODAY)[0];
      expect(home, item.kind).toBeDefined();
      render(h(HomeItem, { row: home as NonNullable<typeof home> }));
      const fromHome = drawn();
      cleanup();
      render(h(TasksItem, { row: taskRowOf(item, TODAY), canStart: true }));
      const fromTasks = drawn();
      expect(fromTasks, item.kind).toBe(fromHome);
      expect(fromHome).toContain('data-component="icon"');
      expect(fromHome).toMatch(/chevron/);
      cleanup();
    }
  });

  it('gives every kind of item its module glyph and never a status circle', () => {
    const glyphs = Object.values(TASK_GLYPH) as string[];
    expect(glyphs.filter((name) => ['circle', 'half-circle', 'check-circle'].includes(name))).toEqual([]);
    expect(TASK_GLYPH.checkin).toBe(TASK_GLYPH.checkins_overdue); // a check-in is the same glyph on every list
    expect(TASK_GLYPH.approvals_waiting).toBe(TASK_GLYPH.goals_at_risk);
  });

  it('is the one row component: the three lists carry no row of their own', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
    for (const file of ['areas/home/components/attention/AttentionItem.tsx', 'areas/tasks/components/TaskRow.tsx', 'areas/team/components/AttentionItem.tsx']) {
      const source = readFileSync(join(root, file), 'utf8');
      expect(source, file).toMatch(/shared\/taskRow\/TaskRow\.tsx/);
      expect(source, file).not.toMatch(/<Link|<Icon|styles\.row/);
    }
    expect(TeamItem).toBeTypeOf('function');
  });
});
