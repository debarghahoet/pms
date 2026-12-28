// @vitest-environment happy-dom
// My team in the pilot through the fake Worker: the table of direct reports with its counts in words, a report's page for a direct manager (the two
// lists, the rating drawer for the open period, the assign form) and for someone who may only look, and a person nobody may see. Synthetic people.
import { PILOT_KPI_ENDPOINTS, type PilotPersonTeam, type PilotTeam } from '@pms/contracts/api';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { openApp } from '../../testing/app.ts';
import { apiError, fakeId, on, signedIn, wsPerson } from '../../testing/fakeWorker.ts';
import { expectOneLineRows } from '../../testing/oneLine.ts';
import { KPI_DRAWER, KPI_FORM } from '../kpis/copy.ts';
import { ENGINEER, kpi, useKpiTestSetup, viewOf } from '../kpis/fixtures.ts';
import { PILOT_TEAM } from './copy.ts';

useKpiTestSetup();

const MANAGER_SESSION = { capabilities: ['workspace.manager' as const] };
const open = (path: string, answers: Record<string, never> | Record<string, unknown>) => openApp(path, signedIn(MANAGER_SESSION, answers as never), 'pilot');
const main = (): HTMLElement => document.querySelector('main') ?? document.body;

const TEAM: PilotTeam = {
  today: '2026-12-09',
  month: '2026-12',
  people: [
    { person: ENGINEER, activeKpis: 3, checkinsDue: 3, checkinsWritten: 2, rateable: 3, rated: 1, toRate: 2, selfFeedbackOpen: 0 },
    { person: wsPerson(3, 'Tech Engineer B'), activeKpis: 0, checkinsDue: 0, checkinsWritten: 0, rateable: 0, rated: 0, toRate: 0, selfFeedbackOpen: 0 },
  ],
};

const REPORT = viewOf({
  isSelf: false,
  canAssign: true,
  canRate: true,
  assigned: [
    kpi(1, 'Ship the payments retry service', { canEdit: true, createdAt: '2026-12-01T05:30:00.000Z', period: 'quarterly', ratingOpen: ['2026-Q4'], notes: [{ month: '2026-12', comment: 'Shipped, with the runbook.', at: '2026-12-02T05:30:00.000Z' }] }),
  ],
  own: [kpi(3, 'Write the migration guide', { origin: 'own', createdBy: { id: ENGINEER.id, displayName: ENGINEER.displayName } })],
});

describe('My team (pilot)', () => {
  it('lists the direct reports with check-ins written and ratings as counts in words, each a link to their page', async () => {
    await open('/team', on(PILOT_KPI_ENDPOINTS['API-377'], () => TEAM));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(PILOT_TEAM.title);
    expect(main().textContent).toContain(PILOT_TEAM.purpose);
    const table = within(main()).getByRole('table', { name: PILOT_TEAM.card.caption });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows[0]?.textContent).toContain('Tech Engineer A');
    expect(rows[0]?.textContent).toContain('2 of 3');
    expect(rows[0]?.textContent).toContain('1 of 3');
    expect(rows[1]?.textContent).toContain('—'); // no check-in due, no KPIs: a dash, never "0 of 0"
    expect(rows[1]?.textContent).not.toContain('0 of 0');
    expect(within(rows[0] as HTMLElement).getByRole('link').getAttribute('href')).toBe(`/team/${ENGINEER.id}`);
    expect(expectOneLineRows(table)).toHaveLength(2);
  });

  it('says so when nobody reports to the viewer', async () => {
    await open('/team', on(PILOT_KPI_ENDPOINTS['API-377'], () => ({ ...TEAM, people: [] })));
    expect(main().textContent).toContain(PILOT_TEAM.card.empty);
  });
});

describe("A report's page (pilot)", () => {
  const NOBODY: PilotPersonTeam = { today: TEAM.today, month: TEAM.month, people: [], reportsTo: null };
  const answers = (view = REPORT, team: PilotPersonTeam = NOBODY) => ({ ...on(PILOT_KPI_ENDPOINTS['API-371'], () => view), ...on(PILOT_KPI_ENDPOINTS['API-414'], () => team) });

  it("shows the person's name, role and team, and the two lists, with the assign action for their direct manager", async () => {
    await open(`/team/${ENGINEER.id}`, answers());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Tech Engineer A');
    expect(main().textContent).toContain('Engineer');
    const assigned = within(main()).getByRole('table', { name: PILOT_TEAM.person.assigned.table });
    expect(assigned.textContent).toContain('Ship the payments retry service');
    expect(assigned.textContent).toContain('Quarterly');
    expect(assigned.textContent).toContain('Written'); // a check-in written: the person gives a comment only, so no level beside it
    expect(assigned.textContent).not.toMatch(/Written\s*·/);
    expect(assigned.textContent).toContain('To rate · Q4 2026');
    expect(within(assigned).getByRole('columnheader', { name: 'Check-in' })).toBeTruthy();
    expect(within(main()).getByRole('table', { name: PILOT_TEAM.person.own.table }).textContent).toContain('Write the migration guide');
    expect(within(main()).getByRole('button', { name: PILOT_TEAM.person.assign })).toBeTruthy();
    expect(main().textContent).toContain(PILOT_TEAM.person.assigned.you);
  });

  it('offers no assign action to a manager further up or an admin, who may only look', async () => {
    await open(`/team/${ENGINEER.id}`, answers({ ...REPORT, canAssign: false, canRate: false }));
    expect(within(main()).queryByRole('button', { name: PILOT_TEAM.person.assign })).toBeNull();
    expect(main().textContent).toContain(PILOT_TEAM.person.assigned.other);
  });

  it('opens the rating form for the period whose window is open, named by the period, and saves it', async () => {
    const saved: unknown[] = [];
    const rate = on(PILOT_KPI_ENDPOINTS['API-376'], ({ params, body }) => (saved.push({ params, body }), { id: params.id, version: 1 }));
    await open(`/team/${ENGINEER.id}?kpi=${REPORT.assigned[0]?.id}`, { ...answers(), ...rate });
    const drawer = await screen.findByRole('dialog', { name: 'Ship the payments retry service' });
    expect(drawer.textContent).toContain(KPI_DRAWER.rating.heading('2026-Q4')); // "Rate Q4 2026"
    expect(drawer.textContent).not.toContain('Their view');
    expect(drawer.textContent).toContain('Shipped, with the runbook.');
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: KPI_DRAWER.rating.save })));
    expect(saved).toEqual([]);
    expect(drawer.textContent).toContain(KPI_DRAWER.rating.missingLevel);
    expect(within(drawer).getAllByRole('radio').map((r) => r.closest('label')?.textContent)).toEqual(['Not started', 'Off track', 'On track', 'Beyond expectations']); // the rating is a row of status chips
    expect(drawer.querySelector('[data-component="status-choice"]')).not.toBeNull();
    await act(() => fireEvent.click(within(drawer).getByRole('radio', { name: 'On track' })));
    await act(() => fireEvent.change(within(drawer).getByLabelText(new RegExp(KPI_DRAWER.rating.comment)), { target: { value: 'A good quarter.' } }));
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: KPI_DRAWER.rating.save })));
    await waitFor(() => expect(saved).toEqual([{ params: { id: REPORT.assigned[0]?.id, periodId: '2026-Q4' }, body: { level: 3, comment: 'A good quarter.' } }]));
  });

  it("rates against the check-in written in any month of its block: a quarterly one written in November counts for Oct–Dec, and the block is named", async () => {
    const quarterly = viewOf({
      isSelf: false,
      canRate: true,
      assigned: [kpi(1, 'Keep review turnaround under a day', { period: 'quarterly', checkin: 'quarterly', ratingOpen: ['2026-Q4'], notes: [{ month: '2026-11', comment: 'Reviews are quick.', at: '2026-11-20T05:30:00.000Z' }] })],
    });
    await open(`/team/${ENGINEER.id}?kpi=${quarterly.assigned[0]?.id}`, answers(quarterly));
    const drawer = await screen.findByRole('dialog', { name: 'Keep review turnaround under a day' });
    expect(drawer.textContent).toContain(KPI_DRAWER.rating.theirNote('Tech Engineer A', 'Oct–Dec 2026'));
    expect(drawer.textContent).toContain('Reviews are quick.');
    expect(drawer.textContent).not.toContain(KPI_DRAWER.rating.noNote);
  });

  it("assigns a KPI to the report from the header action, with the person's team period and check-ins to start with", async () => {
    const made: unknown[] = [];
    const create = on(PILOT_KPI_ENDPOINTS['API-372'], ({ body }) => (made.push(body), { id: fakeId(300), version: 1 }));
    await open(`/team/${ENGINEER.id}?add=1`, { ...answers({ ...REPORT, defaultPeriod: 'half_yearly', defaultCheckin: 'quarterly' }), ...create });
    const drawer = await screen.findByRole('dialog', { name: KPI_FORM.assignTitle('Tech Engineer A') });
    expect(within(drawer).getByRole('button', { name: /Half-yearly/ })).toBeTruthy();
    expect(within(drawer).getByRole('button', { name: /Quarterly/ })).toBeTruthy(); // the Check-ins select, beside Period
    await act(() => fireEvent.change(within(drawer).getByLabelText(new RegExp(KPI_FORM.title)), { target: { value: 'Mentor the new joiners' } }));
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: KPI_FORM.assign })));
    await waitFor(() => expect(made.length).toBe(1));
    expect(made).toEqual([{ personId: ENGINEER.id, title: 'Mentor the new joiners', period: 'half_yearly', checkin: 'quarterly' }]);
  });

  it('lists their team for someone who manages people, each a link down to that person\'s page, and no card for someone who manages nobody', async () => {
    await open(`/team/${ENGINEER.id}`, answers({ ...REPORT, canAssign: false, canRate: false }, { ...NOBODY, people: TEAM.people, reportsTo: wsPerson(9, 'Tech Head') }));
    const table = within(main()).getByRole('table', { name: PILOT_TEAM.person.theirTeam.caption });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.textContent?.includes('Tech Engineer'))).toEqual([true, true]);
    expect(within(rows[1] as HTMLElement).getByRole('link').getAttribute('href')).toBe(`/team/${wsPerson(3, 'Tech Engineer B').id}`);
    expect(main().textContent).toContain(PILOT_TEAM.person.theirTeam.heading);
    cleanup();
    await open(`/team/${ENGINEER.id}`, answers());
    expect(within(main()).queryByRole('table', { name: PILOT_TEAM.person.theirTeam.caption })).toBeNull();
    expect(main().textContent).not.toContain(PILOT_TEAM.person.theirTeam.heading);
  });

  it("goes back up one level: a manager further up returns to the person's manager, a direct manager to My team", async () => {
    const above = wsPerson(5, 'Tech Manager A');
    await open(`/team/${ENGINEER.id}`, answers({ ...REPORT, canAssign: false, canRate: false }, { ...NOBODY, reportsTo: above }));
    expect(within(main()).getByRole('link', { name: new RegExp('Tech Manager A') }).getAttribute('href')).toBe(`/team/${above.id}`);
    cleanup();
    await open(`/team/${ENGINEER.id}`, answers(REPORT, { ...NOBODY, reportsTo: wsPerson(6, 'Me, their manager') }));
    expect(within(main()).getByRole('link', { name: new RegExp(PILOT_TEAM.person.back.label) }).getAttribute('href')).toBe('/team');
    expect(within(main()).queryByRole('link', { name: /Me, their manager/ })).toBeNull();
  });

  it('is "Page not found" for a person nobody may see, as for one that does not exist', async () => {
    await open(`/team/${fakeId(77)}`, on(PILOT_KPI_ENDPOINTS['API-371'], () => apiError('NOT_FOUND', 404)));
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Page not found');
    cleanup();
  });
});

