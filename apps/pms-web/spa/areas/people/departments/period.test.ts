// @vitest-environment happy-dom
// The pilot's default KPI period and check-in cadence of a department, in the departments table: each column comes only with the option the pilot's page gives, and
// its menu shows the value, offers the choices, and tells the change. (The page reads PRODUCT at build time, so the column is tested where it is made.)
import { columnOrderViolations } from '@pms/ui';
import { createElement as h } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { departmentColumns } from './columns.tsx';
import { CheckinMenu } from './CheckinMenu.tsx';
import { PeriodMenu } from './PeriodMenu.tsx';

afterEach(cleanup);

const DEPARTMENT = { id: '00000000-0000-4000-8000-000000000900', name: 'Technology', parent: null, head: null, peopleCount: 3 };

describe('the departments table', () => {
  it('has no period column in the full product, and one before the numeric People column in the pilot', () => {
    const plain = departmentColumns({ peopleHref: () => '' });
    expect(plain.map((c) => c.id)).toEqual(['name', 'parent', 'head', 'people']);
    const pilot = departmentColumns({ peopleHref: () => '', period: { of: () => 'quarterly', set: () => undefined, viewOnly: false } });
    expect(pilot.map((c) => c.id)).toEqual(['name', 'parent', 'head', 'period', 'people']);
    expect(columnOrderViolations(pilot)).toEqual([]);
  });

  it('has the check-ins column beside the period one, before the others', () => {
    const noop = { of: () => 'quarterly' as const, set: () => undefined, viewOnly: false };
    const pilot = departmentColumns({ peopleHref: () => '', period: noop, checkin: noop });
    expect(pilot.map((c) => c.id)).toEqual(['name', 'parent', 'head', 'period', 'checkin', 'people']);
    expect(columnOrderViolations(pilot)).toEqual([]);
    expect(pilot.reduce((sum, c) => sum + Number.parseInt(String(c.width ?? '0'), 10), 0)).toBeLessThanOrEqual(100);
  });

  it("shows a department's cadence in its cell, offers the three, and tells the change", async () => {
    const set = vi.fn();
    const columns = departmentColumns({ peopleHref: () => '', checkin: { of: () => 'bimonthly', set, viewOnly: false } });
    const cell = columns.find((c) => c.id === 'checkin')?.cell(DEPARTMENT);
    render(h('div', null, cell));
    await act(() => fireEvent.click(screen.getByRole('button', { name: /^Every 2 months: default check-ins of Technology/ })));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(['Monthly', 'Every 2 months', 'Quarterly']);
    await act(() => fireEvent.click(within(document.body).getByRole('menuitem', { name: 'Quarterly' })));
    expect(set).toHaveBeenCalledWith(DEPARTMENT.id, 'quarterly');
  });

  it('shows a dash while the cadences are read', () => {
    render(h(CheckinMenu, { departmentName: 'Technology', checkin: undefined, onChange: () => undefined, viewOnly: false }));
    expect(screen.getByText('—')).toBeTruthy();
  });

  it("shows a department's period in its cell and tells the change", async () => {
    const set = vi.fn();
    const columns = departmentColumns({ peopleHref: () => '', period: { of: () => 'quarterly', set, viewOnly: false } });
    const cell = columns.find((c) => c.id === 'period')?.cell(DEPARTMENT);
    render(h('div', null, cell));
    const trigger = screen.getByRole('button', { name: /^Quarterly: default KPI period of Technology/ });
    await act(() => fireEvent.click(trigger));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(['Monthly', 'Quarterly', 'Half-yearly', 'Yearly']);
    await act(() => fireEvent.click(within(document.body).getByRole('menuitem', { name: 'Yearly' })));
    expect(set).toHaveBeenCalledWith(DEPARTMENT.id, 'yearly');
  });

  it('shows a dash while the periods are read', () => {
    render(h(PeriodMenu, { departmentName: 'Technology', period: undefined, onChange: () => undefined, viewOnly: false }));
    expect(screen.getByText('—')).toBeTruthy();
  });
});
