// The check-in cadence's reading of a KPI for the screens (P12): the table's cell and the drawer's block, both through the contracts' one owed rule.
import type { PilotKpi } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { blockState, checkinForRating, checkinState, startMonth } from './model.ts';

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

const twoMonths = (today: string): { view: ReturnType<typeof view>; months: string[] } => {
  const current = today.slice(0, 7);
  const previous = Number(current.slice(5)) === 1 ? `${Number(current.slice(0, 4)) - 1}-12` : `${current.slice(0, 5)}${String(Number(current.slice(5)) - 1).padStart(2, '0')}`;
  return { view: { today, window: { current, previous } }, months: [current, previous] };
};

describe('the month the drawer opens on', () => {
  it("is last month's while its block is owed, this month once nothing is owed", () => {
    const a = twoMonths('2026-12-09');
    expect(startMonth(kpi('monthly', ['2026-12']), a.view, a.months)).toBe('2026-11');
    expect(startMonth(kpi('monthly', ['2026-11', '2026-12']), a.view, a.months)).toBe('2026-12');
    expect(startMonth(kpi('monthly', []), a.view, a.months)).toBe('2026-11'); // the oldest owed first
  });

  it("is the due month of the owed block, even when it is last month and this month is in another block", () => {
    const a = twoMonths('2027-01-20');
    expect(startMonth(kpi('quarterly', []), a.view, a.months)).toBe('2026-12');
  });

  it('is the month of the current block that holds the check-in when nothing is owed, so "Written" sits above the words', () => {
    const a = twoMonths('2026-12-09');
    expect(startMonth(kpi('bimonthly', ['2026-11']), a.view, a.months)).toBe('2026-11');
    expect(startMonth(kpi('quarterly', ['2026-10']), a.view, a.months)).toBe('2026-12'); // October is not writable now: this month
  });

  it("is this month when nothing is owed and nothing is written, and honours the cadence's own start month", () => {
    const a = twoMonths('2026-11-09');
    expect(startMonth(kpi('quarterly', []), a.view, a.months)).toBe('2026-11');
    const b = twoMonths('2026-12-09');
    expect(startMonth({ ...kpi('monthly', []), checkinFrom: '2026-12' }, b.view, b.months)).toBe('2026-12'); // November is before the change
    expect(checkinState({ ...kpi('monthly', []), checkinFrom: '2026-12' }, b.view)).toBe('toWrite');
    expect(checkinState({ ...kpi('quarterly', []), checkinFrom: '2027-01' }, twoMonths('2027-01-20').view)).toBe('notDue'); // the Oct–Dec block is not owed under a cadence that began in January
  });
});

describe("the check-in the manager rates against", () => {
  it('is the latest one written in any month of the block, labelled by the block', () => {
    const block = kpi('quarterly', ['2026-10', '2026-11']);
    expect(checkinForRating(block, '2026-Q4').note?.month).toBe('2026-11');
    expect(checkinForRating(block, '2026-Q4').label).toBe('Oct–Dec 2026');
    expect(checkinForRating(kpi('bimonthly', ['2026-12']), '2026-12').note?.month).toBe('2026-12');
    expect(checkinForRating(kpi('bimonthly', ['2026-10']), '2026-12')).toEqual({ note: undefined, label: 'Nov–Dec 2026' }); // October is another block
    expect(checkinForRating(kpi('monthly', ['2026-11']), '2026-11').label).toBe('November 2026');
  });
});
