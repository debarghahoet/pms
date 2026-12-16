// @vitest-environment happy-dom
// Goals with a lot of data and with none (docs/design/ui-standards.md, "Scale: design for any number"): 200 goals with 60-character titles
// in a tree eight levels deep, 200 goals waiting for approval, and nothing at all. The goals sit in one card of the panel row's height
// (the rows scroll inside it), the approvals page by ten, the tree keeps every level, and the strip keeps its four tiles.
import { WS_OKR_ENDPOINTS, type WsOkrObjectiveSummary } from '@pms/contracts/api';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { on, signedIn } from '../../testing/fakeWorker.ts';
import { GOALS } from './copy.ts';
import { CONTEXT, goal, installAreaHooks, listOf, openGoals } from './fixtures.ts';
import { GOALS_PAGE } from './list/GoalsCard.tsx';

installAreaHooks();

const TITLE = 'A goal whose title runs on and on to the sixty characters';
const many = (count: number, more: (n: number) => Partial<WsOkrObjectiveSummary> = () => ({})): WsOkrObjectiveSummary[] =>
  Array.from({ length: count }, (_, n) => goal(2000 + n, { title: `${TITLE.slice(0, 55)}${String(n).padStart(5, '0')}`, owner: { id: goal(1).owner.id, displayName: 'A person whose name runs on to the sixty character limit' }, ...more(n) }));

describe('Goals with a lot of data', () => {
  it('draws 200 goals eight levels deep as one tree with every level named, in one card', async () => {
    const items = many(200, (n) => ({ parentId: n % 8 === 0 ? null : goal(2000 + n - 1).id, childCount: n % 8 === 7 ? 0 : 1 }));
    await openGoals(signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf(items)), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) }), '/goals?view=alignment');
    const tree = await screen.findByRole('treegrid', { name: GOALS.tree.label });
    const rows = await within(tree).findAllByRole('row');
    expect(rows).toHaveLength(200);
    expect(Math.max(...rows.map((row) => Number(row.getAttribute('aria-level'))))).toBe(8);
    expect(document.querySelectorAll('[data-component="card"]')).toHaveLength(1); // the tree has no chart: one card, whatever the number of goals
    expect(document.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(4);
  });

  it('keeps My goals in one card of the same height beside the strip and the chart, 200 goals or three', async () => {
    await openGoals(signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf(many(200))), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) }));
    expect(document.querySelectorAll('[data-component="card"]')).toHaveLength(2); // the chart and the goals
    expect(document.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(4);
    expect(screen.getAllByText(`${TITLE.slice(0, 55)}00000`).length).toBeGreaterThan(0);
  });

  it('pages the goals table by ten, the standard page of a table, not by three', async () => {
    await openGoals(signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf(many(37))), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) }));
    const table = await screen.findByRole('table', { name: GOALS.tableCaption.mine });
    expect(within(table).getAllByRole('row')).toHaveLength(11); // the header and ten goals
    expect(screen.getByText('1–10 of 37')).toBeTruthy();
    expect(GOALS_PAGE).toBe(10);
  });

  it('pages 200 goals waiting for approval by ten', async () => {
    const waiting = many(200, () => ({ state: 'draft', approvalState: 'submitted' }));
    const worker = signedIn({ capabilities: ['workspace.manager'] }, {
      ...on(WS_OKR_ENDPOINTS['API-200'], ({ query }) => (query?.view === 'approvals' ? listOf(waiting) : listOf([]))),
      ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT),
    });
    await openGoals(worker, '/goals?view=team');
    const section = await screen.findByRole('region', { name: GOALS.approvals.title });
    expect(within(within(section).getByRole('table', { name: GOALS.tableCaption.approvals })).getAllByRole('row')).toHaveLength(11);
    expect(within(section).getByText('1–10 of 200')).toBeTruthy();
  });
});

describe('Goals with none', () => {
  it('keeps the strip, the toolbar and the card, and says what goes here', async () => {
    await openGoals(signedIn({}, { ...on(WS_OKR_ENDPOINTS['API-200'], () => listOf([])), ...on(WS_OKR_ENDPOINTS['API-217'], () => CONTEXT) }));
    expect(document.querySelectorAll('[data-component="kpi-strip-item"]')).toHaveLength(4);
    expect(document.querySelectorAll('[data-component="period-picker"]')).toHaveLength(1);
    expect(screen.getAllByText(GOALS.empty.mine('current', GOALS.period('2026-Q4'))).length).toBeGreaterThanOrEqual(1);
  });
});
