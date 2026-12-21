// The check-in cadence's reading of a KPI for the screens (P12): the table's cell and the drawer's block, both through the contracts' one owed rule.
import type { PilotKpi } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { blockState, checkinState } from './model.ts';

const kpi = (checkin: PilotKpi['checkin'], months: string[], createdAt = '2026-07-01T05:30:00.000Z'): Pick<PilotKpi, 'checkin' | 'notes' | 'createdAt'> => ({
  checkin,
  createdAt,
  notes: months.map((month) => ({ month, comment: 'x', at: '2026-12-01T05:30:00.000Z' })),
});
const view = (today: string) => ({ today, window: { current: today.slice(0, 7), previous: '' } });

describe('the table cell', () => {
  it('asks for a monthly check-in every month, and for last month too while its window is open', () => {
    expect(checkinState(kpi('monthly', []), view('2026-12-09'))).toBe('toWrite');
    expect(checkinState(kpi('monthly', ['2026-12']), view('2026-12-09'))).toBe('toWrite'); // November is still owed (to 31 December)
    expect(checkinState(kpi('monthly', ['2026-11', '2026-12']), view('2026-12-09'))).toBe('written');
  });

  it('asks for a quarterly check-in only in the due month and the month after, and counts one from any month of the block', () => {
    expect(checkinState(kpi('quarterly', []), view('2026-11-09'))).toBe('notDue'); // Oct and Nov are not due months
    expect(checkinState(kpi('quarterly', ['2026-10']), view('2026-11-09'))).toBe('written'); // written early
    expect(checkinState(kpi('quarterly', []), view('2026-12-09'))).toBe('toWrite');
    expect(checkinState(kpi('quarterly', ['2026-10']), view('2026-12-09'))).toBe('written');
    expect(checkinState(kpi('quarterly', []), view('2027-01-20'))).toBe('toWrite'); // December's block is open to 31 January
    expect(checkinState(kpi('quarterly', []), view('2027-02-02'))).toBe('notDue'); // and then nothing is asked until March
  });

  it('asks for every 2 months in the second month of a block', () => {
    expect(checkinState(kpi('bimonthly', ['2026-12']), view('2026-12-09'))).toBe('written');
    expect(checkinState(kpi('bimonthly', []), view('2026-12-09'))).toBe('toWrite');
  });

  it('asks nothing for a block that ended before the KPI was made', () => {
    expect(checkinState(kpi('monthly', [], '2026-12-02T05:30:00.000Z'), view('2026-12-09'))).toBe('toWrite'); // December's own block
    expect(checkinState(kpi('quarterly', [], '2027-01-02T05:30:00.000Z'), view('2027-01-09'))).toBe('notDue'); // made after the Oct–Dec block ended
  });
});

describe("the drawer's block", () => {
  it('is to write when the block is owed, written when a month of it has a check-in, otherwise not due', () => {
    expect(blockState(kpi('bimonthly', []), '2026-12', '2026-12-09')).toBe('toWrite');
    expect(blockState(kpi('bimonthly', ['2026-11']), '2026-12', '2026-12-09')).toBe('written'); // the block's first month counts for the block
    expect(blockState(kpi('quarterly', []), '2026-11', '2026-11-09')).toBe('notDue');
  });
});
