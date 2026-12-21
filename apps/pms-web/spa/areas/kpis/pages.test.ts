// @vitest-environment happy-dom
// My KPIs through the fake Worker: the two lists with their words and no numbers, the empty and failed states, the KPI's drawer by its address
// (the person's check-in form, its block, the history with the cadence), adding one's own KPI with its period and check-ins, and view-only. Synthetic people named by role.
import { PILOT_KPI_ENDPOINTS } from '@pms/contracts/api';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { openApp } from '../../testing/app.ts';
import { apiError, fakeId, on, signedIn } from '../../testing/fakeWorker.ts';
import { expectOneLineRows } from '../../testing/oneLine.ts';
import { KPI_DRAWER, KPI_FORM, KPIS } from './copy.ts';
import { kpi, mineOf, MINE, useKpiTestSetup, viewOf } from './fixtures.ts';

useKpiTestSetup();

const open = (path: string, worker = signedIn({}, mineOf())) => openApp(path, worker, 'pilot');
const main = (): HTMLElement => document.querySelector('main') ?? document.body;

describe('My KPIs', () => {
  it("shows the title and purpose line, 'From your manager' and 'My own', and each KPI with its period, check-in and rating in words", async () => {
    await open('/kpis');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(KPIS.title);
    expect(main().textContent).toContain(KPIS.purpose);
    expect(document.title).toBe('My KPIs · PMS');
    const assigned = within(main()).getByRole('table', { name: KPIS.table.assigned });
    const rows = within(assigned).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Ship the payments retry service'),
      expect.stringContaining('Keep review turnaround under a day'),
    ]);
    expect(rows[0]?.textContent).toContain('Monthly');
    expect(rows[0]?.textContent).toContain(KPIS.table.checkin.written);
    expect(rows[0]?.textContent).toContain('Beyond expectations · Nov 2026'); // the latest rating, by its label and the period it is for
    expect(within(assigned).getByRole('columnheader', { name: 'Latest rating' })).toBeTruthy();
    expect(rows[1]?.textContent).toContain('Quarterly');
    expect(rows[1]?.textContent).toContain(KPIS.table.checkin.toWrite);
    expect(rows[1]?.textContent).toContain(KPIS.table.rating.none);
    expect(rows[0]?.querySelector('[data-component="status-chip"][data-strong]')?.textContent).toBe('Beyond expectations'); // the rating is a read-only chip, the strong green for the top one
    expect(expectOneLineRows(assigned, { inline: ['Latest rating'] })).toHaveLength(2); // the chip's word, then the period, on one line
    const own = within(main()).getByRole('table', { name: KPIS.table.own });
    expect(within(own).getByText('Write the migration guide')).toBeTruthy();
    expect(main().textContent).toContain(KPIS.sections.own.note);
    expect(main().textContent).not.toMatch(/\b[1-4]\s*\/\s*4\b|%/); // no number stands for a level
  });

  it('says what a KPI is when there is none, and a section with none says so', async () => {
    await open('/kpis', signedIn({}, mineOf(viewOf())));
    expect(main().textContent).toContain(KPIS.empty.title);
    cleanup();
    await open('/kpis', signedIn({}, mineOf(viewOf({ own: [kpi(3, 'Only mine', { origin: 'own', createdBy: { id: fakeId(2), displayName: 'Tech Engineer A' } })] }))));
    expect(main().textContent).toContain(KPIS.emptyAssigned);
  });

  it('has no self feedback banner: a request for it is an item in the inbox (P12), so My KPIs does not read it', async () => {
    const worker = signedIn({}, mineOf());
    await open('/kpis', worker);
    const calls = worker.calls.map((call) => call.split('?')[0]);
    expect(calls).toContain('GET /api/v1/pilot/kpis/mine');
    expect(calls).not.toContain('GET /api/v1/pilot/self-feedback/mine');
  });

  it("shows a page that couldn't be loaded", async () => {
    await open('/kpis', signedIn({}, on(PILOT_KPI_ENDPOINTS['API-370'], () => apiError('INTERNAL', 500))));
    expect(main().textContent).toContain(KPIS.failed);
  });

  it("opens a KPI's drawer from its address, with the check-in form and the history", async () => {
    await open(`/kpis?kpi=${MINE.assigned[0]?.id}`);
    const drawer = await screen.findByRole('dialog', { name: 'Ship the payments retry service' });
    expect(drawer.textContent).toContain(KPI_DRAWER.assignedBy('Tech Manager A'));
    expect(drawer.textContent).toContain(KPI_DRAWER.period('monthly'));
    expect(within(drawer).getByLabelText(KPI_DRAWER.note.comment)).toBeTruthy();
    expect((within(drawer).getByLabelText(KPI_DRAWER.note.comment) as HTMLTextAreaElement).value).toBe('Shipped, with the runbook.');
    expect(within(drawer).queryAllByRole('radio').map((r) => r.textContent)).toEqual(['December', 'November']); // only the month switch: the person gives a comment, no level
    expect(drawer.textContent).not.toMatch(/How do you think|Your view|Their view/);
    expect(drawer.textContent).toContain(KPI_DRAWER.history.heading);
    expect(drawer.textContent).toContain('Went well.'); // a past note, as words only, in the history
    expect(drawer.textContent).toContain('Excellent delivery.');
  });

  it("saves the check-in that is owed (last month's, still open on 9 December), and asks for what is missing first", async () => {
    const saved: unknown[] = [];
    const worker = signedIn({}, { ...mineOf(), ...on(PILOT_KPI_ENDPOINTS['API-375'], ({ params, body }) => (saved.push({ params, body }), { id: params.id, version: 2 })) });
    const second = MINE.assigned[1]?.id ?? '';
    await open(`/kpis?kpi=${second}`, worker);
    const drawer = await screen.findByRole('dialog');
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: KPI_DRAWER.note.save })));
    expect(saved).toEqual([]);
    expect(drawer.textContent).toContain(KPI_DRAWER.note.missing);
    await act(() => fireEvent.change(within(drawer).getByLabelText(KPI_DRAWER.note.comment), { target: { value: 'Reviews are quick.' } }));
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: KPI_DRAWER.note.save })));
    // nothing written yet on 9 December: November's check-in is still owed (to 31 December), so the drawer opens on it
    await waitFor(() => expect(saved).toEqual([{ params: { id: second, month: '2026-11' }, body: { comment: 'Reviews are quick.' } }]));
  });

  it("adds one's own KPI with a period and check-ins that start as the team's, in a drawer opened by `?add=1`", async () => {
    const made: unknown[] = [];
    const worker = signedIn({}, { ...mineOf(viewOf({ defaultPeriod: 'quarterly', defaultCheckin: 'bimonthly' })), ...on(PILOT_KPI_ENDPOINTS['API-372'], ({ body }) => (made.push(body), { id: fakeId(200), version: 1 })) });
    await open('/kpis?add=1', worker);
    const drawer = await screen.findByRole('dialog', { name: KPI_FORM.addOwnTitle });
    expect(within(drawer).getByRole('button', { name: /Quarterly/ })).toBeTruthy();
    expect(within(drawer).getByRole('button', { name: /Every 2 months/ })).toBeTruthy(); // the Check-ins select, beside Period
    await act(() => fireEvent.change(within(drawer).getByLabelText(new RegExp(KPI_FORM.title)), { target: { value: 'Learn the billing domain' } }));
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: KPI_FORM.add })));
    await waitFor(() => expect(made.length).toBe(1));
    expect(made).toEqual([{ personId: fakeId(2), title: 'Learn the billing domain', period: 'quarterly', checkin: 'bimonthly' }]);
  });

  it('refuses an empty title', async () => {
    await open('/kpis?add=1');
    const drawer = await screen.findByRole('dialog', { name: KPI_FORM.addOwnTitle });
    await act(() => fireEvent.click(within(drawer).getByRole('button', { name: KPI_FORM.add })));
    expect(drawer.textContent).toContain(KPI_FORM.errors.title);
  });

  it('follows the check-in cadence: "To write" only when a block is due, "Not due yet" between, and the drawer names the block and the cadence', async () => {
    const view = viewOf({
      today: '2026-12-09',
      assigned: [
        kpi(1, 'Bimonthly one', { checkin: 'bimonthly' }), // Nov–Dec, due now, nothing written
        kpi(2, 'Quarterly one', { checkin: 'quarterly', notes: [{ month: '2026-10', comment: 'Early.', at: '2026-10-20T05:30:00.000Z' }] }), // Oct–Dec, written in October
      ],
    });
    await open('/kpis', signedIn({}, mineOf(view)));
    const rows = within(within(main()).getByRole('table', { name: KPIS.table.assigned })).getAllByRole('row').slice(1);
    expect(rows[0]?.textContent).toContain(KPIS.table.checkin.toWrite);
    expect(rows[1]?.textContent).toContain(KPIS.table.checkin.written);
    cleanup();
    const between = viewOf({
      today: '2026-11-09',
      window: { current: '2026-11', previous: '2026-10' },
      assigned: [kpi(3, 'Quarterly between', { checkin: 'quarterly' })],
    });
    await open('/kpis', signedIn({}, mineOf(between)));
    const row = within(within(main()).getByRole('table', { name: KPIS.table.assigned })).getAllByRole('row')[1];
    expect(row?.textContent).toContain(KPIS.table.checkin.notDue);
    expect(row?.textContent).not.toContain(KPIS.table.checkin.toWrite);
    cleanup();
    await open(`/kpis?kpi=${view.assigned[0]?.id}`, signedIn({}, mineOf(view)));
    const drawer = await screen.findByRole('dialog', { name: 'Bimonthly one' });
    expect(drawer.textContent).toContain(KPI_DRAWER.note.heading('Nov–Dec 2026'));
    expect(drawer.textContent).toContain(KPI_DRAWER.note.state.toWrite);
    expect(drawer.textContent).toContain(KPI_DRAWER.history.cadence('bimonthly')); // "Check-ins: Every 2 months", the head of History
  });
  it("opens on the block the check-in is owed for, not always on this month: last month's while it is open, the due block of a quarter, a written month of a block", async () => {
    const note = (month: string) => ({ month, comment: `Written for ${month}.`, at: '2026-12-02T05:30:00.000Z' });
    const heading = async (view: ReturnType<typeof viewOf>, title: string) => {
      await open(`/kpis?kpi=${view.assigned[0]?.id}`, signedIn({}, mineOf(view)));
      const drawer = await screen.findByRole('dialog', { name: title });
      const text = drawer.textContent ?? '';
      const field = within(drawer).getByLabelText(KPI_DRAWER.note.comment) as HTMLTextAreaElement;
      cleanup();
      return { text, value: field.value };
    };
    // monthly: December written, November not, on 9 December: November is owed (to 31 December), so the drawer opens on it, empty and "To write"
    const monthly = await heading(viewOf({ assigned: [kpi(1, 'Monthly one', { notes: [note('2026-12')] })] }), 'Monthly one');
    expect(monthly.text).toContain(KPI_DRAWER.note.heading('November 2026'));
    expect(monthly.text).toContain(KPI_DRAWER.note.state.toWrite);
    expect(monthly.value).toBe('');
    // quarterly: on 20 January the Oct–Dec block is still owed; it must not open on Jan–Mar ("Not due yet")
    const quarterly = await heading(viewOf({ today: '2027-01-20', window: { current: '2027-01', previous: '2026-12' }, assigned: [kpi(1, 'Quarterly one', { checkin: 'quarterly' })] }), 'Quarterly one');
    expect(quarterly.text).toContain(KPI_DRAWER.note.heading('Oct–Dec 2026'));
    expect(quarterly.text).toContain(KPI_DRAWER.note.state.toWrite);
    expect(quarterly.text).not.toContain(KPI_DRAWER.note.state.notDue);
    // bimonthly, written in November, opened in December: nothing is owed, so it opens on November, where the words are, not on an empty December
    const bimonthly = await heading(viewOf({ assigned: [kpi(1, 'Bimonthly one', { checkin: 'bimonthly', notes: [note('2026-11')] })] }), 'Bimonthly one');
    expect(bimonthly.text).toContain(KPI_DRAWER.note.state.written);
    expect(bimonthly.value).toBe('Written for 2026-11.');
  });
});
