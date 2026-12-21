import { describe, expect, it } from 'vitest';
import {
  addMonths,
  checkinBlockLabel,
  checkinBlockOf,
  checkinDeadline,
  checkinOwed,
  checkinSince,
  checkinsOwed,
  isCheckinDueMonth,
  isRatingOpen,
  openRatingPeriods,
  PILOT_CHECKIN,
  PILOT_CHECKIN_LABELS,
  PILOT_PERIOD,
  PILOT_YEAR_START_MONTH,
  periodIdOf,
  periodLabel,
  periodOf,
  ratingOwed,
  ratingWindow,
} from './pilot-periods.ts';

describe('the pilot periods', () => {
  it('count from January: the year starts in month 1', () => {
    expect(PILOT_YEAR_START_MONTH).toBe(1);
  });

  it('place a month in its period', () => {
    expect(periodIdOf('monthly', '2026-12')).toBe('2026-12');
    expect([1, 3, 4, 6, 7, 9, 10, 12].map((m) => periodIdOf('quarterly', `2026-${String(m).padStart(2, '0')}`))).toEqual(['2026-Q1', '2026-Q1', '2026-Q2', '2026-Q2', '2026-Q3', '2026-Q3', '2026-Q4', '2026-Q4']);
    expect([1, 6, 7, 12].map((m) => periodIdOf('half_yearly', `2026-${String(m).padStart(2, '0')}`))).toEqual(['2026-H1', '2026-H1', '2026-H2', '2026-H2']);
    expect(periodIdOf('yearly', '2026-12')).toBe('2026');
    expect(periodIdOf('yearly', '2027-01')).toBe('2027');
  });

  it('read an id back into its kind and its first and last month', () => {
    expect(periodOf('2026-Q4')).toEqual({ kind: 'quarterly', id: '2026-Q4', first: '2026-10', last: '2026-12' });
    expect(periodOf('2026-H1')).toEqual({ kind: 'half_yearly', id: '2026-H1', first: '2026-01', last: '2026-06' });
    expect(periodOf('2026')).toEqual({ kind: 'yearly', id: '2026', first: '2026-01', last: '2026-12' });
    expect(periodOf('2026-02')).toEqual({ kind: 'monthly', id: '2026-02', first: '2026-02', last: '2026-02' });
    for (const bad of ['2026-13', '2026-00', '2026-Q5', '2026-Q0', '2026-H3', '26-Q1', '2026-q1', '2026-', '', 'Q1 2026']) expect(periodOf(bad), bad).toBeNull();
  });

  it('round-trip: the period of every month names that month', () => {
    for (const kind of PILOT_PERIOD) {
      for (let i = 0; i < 36; i += 1) {
        const month = addMonths('2025-01', i);
        const parts = periodOf(periodIdOf(kind, month));
        expect(parts !== null && parts.first <= month && month <= parts.last, `${kind} ${month}`).toBe(true);
      }
    }
  });

  it('open a rating window on the first day of the last month and shut it at the end of the next month', () => {
    expect(ratingWindow(periodOf('2026-Q4')!)).toEqual({ opensOn: '2026-12-01', closesOn: '2027-01-31' }); // crosses the year end
    expect(ratingWindow(periodOf('2026-H1')!)).toEqual({ opensOn: '2026-06-01', closesOn: '2026-07-31' });
    expect(ratingWindow(periodOf('2026')!)).toEqual({ opensOn: '2026-12-01', closesOn: '2027-01-31' });
    expect(ratingWindow(periodOf('2026-12')!)).toEqual({ opensOn: '2026-12-01', closesOn: '2027-01-31' });
    expect(ratingWindow(periodOf('2026-01')!)).toEqual({ opensOn: '2026-01-01', closesOn: '2026-02-28' }); // a short month
    expect(ratingWindow(periodOf('2028-01')!).closesOn).toBe('2028-02-29'); // a leap year
  });

  it('tell whether a window is open on a date, edges included', () => {
    expect(isRatingOpen('2026-Q4', '2026-11-30')).toBe(false);
    expect(isRatingOpen('2026-Q4', '2026-12-01')).toBe(true);
    expect(isRatingOpen('2026-Q4', '2027-01-31')).toBe(true);
    expect(isRatingOpen('2026-Q4', '2027-02-01')).toBe(false);
    expect(isRatingOpen('2026-Q5', '2026-12-09')).toBe(false);
  });

  it('list what can be rated on a date, by kind', () => {
    expect(openRatingPeriods('monthly', '2026-12-09')).toEqual(['2026-11', '2026-12']);
    expect(openRatingPeriods('monthly', '2027-01-01')).toEqual(['2026-12', '2027-01']); // across the year end
    expect(openRatingPeriods('quarterly', '2026-12-09')).toEqual(['2026-Q4']);
    expect(openRatingPeriods('quarterly', '2027-01-20')).toEqual(['2026-Q4']);
    expect(openRatingPeriods('quarterly', '2027-02-10')).toEqual([]);
    expect(openRatingPeriods('quarterly', '2026-10-31')).toEqual(['2026-Q3']);
    expect(openRatingPeriods('quarterly', '2026-11-01')).toEqual([]);
    expect(openRatingPeriods('half_yearly', '2026-07-15')).toEqual(['2026-H1']);
    expect(openRatingPeriods('half_yearly', '2026-08-01')).toEqual([]);
    expect(openRatingPeriods('half_yearly', '2026-12-31')).toEqual(['2026-H2']);
    expect(openRatingPeriods('yearly', '2026-12-09')).toEqual(['2026']);
    expect(openRatingPeriods('yearly', '2027-01-31')).toEqual(['2026']);
    expect(openRatingPeriods('yearly', '2027-03-01')).toEqual([]);
  });

  it('name a period in words', () => {
    expect([periodLabel('2026-12'), periodLabel('2026-Q4'), periodLabel('2026-H1'), periodLabel('2026'), periodLabel('nonsense')]).toEqual(['December 2026', 'Q4 2026', 'H1 2026', '2026', 'nonsense']);
  });

  it('list what is still owed for a rating: the open periods not rated, oldest first, none before the KPI was made', () => {
    expect(ratingOwed('monthly', '2026-12-21', [])).toEqual(['2026-11', '2026-12']);
    expect(ratingOwed('monthly', '2026-12-21', ['2026-11'])).toEqual(['2026-12']);
    expect(ratingOwed('monthly', '2026-12-21', ['2026-11', '2026-12'])).toEqual([]);
    expect(ratingOwed('monthly', '2026-12-21', [], '2026-12')).toEqual(['2026-12']); // made in December: November is not owed
    expect(ratingOwed('quarterly', '2027-01-31', [])).toEqual(['2026-Q4']);
    expect(ratingOwed('quarterly', '2027-02-01', [])).toEqual([]); // the window has shut
    expect(ratingOwed('yearly', '2026-12-21', ['2025'])).toEqual(['2026']);
  });
});

describe('the check-in cadence', () => {
  it('has three cadences with their words', () => {
    expect(PILOT_CHECKIN).toEqual(['monthly', 'bimonthly', 'quarterly']);
    expect(PILOT_CHECKIN.map((c) => PILOT_CHECKIN_LABELS[c])).toEqual(['Monthly', 'Every 2 months', 'Quarterly']);
  });

  it('places a month in its block, counting from the start of the year as quarters do', () => {
    expect(checkinBlockOf('monthly', '2026-12')).toEqual({ first: '2026-12', last: '2026-12' });
    const months = Array.from({ length: 12 }, (_, i) => addMonths('2026-01', i));
    expect(months.map((m) => checkinBlockOf('bimonthly', m).first)).toEqual(['2026-01', '2026-01', '2026-03', '2026-03', '2026-05', '2026-05', '2026-07', '2026-07', '2026-09', '2026-09', '2026-11', '2026-11']);
    expect(months.map((m) => checkinBlockOf('quarterly', m).last)).toEqual(['2026-03', '2026-03', '2026-03', '2026-06', '2026-06', '2026-06', '2026-09', '2026-09', '2026-09', '2026-12', '2026-12', '2026-12']);
    expect(checkinBlockOf('quarterly', '2027-01')).toEqual({ first: '2027-01', last: '2027-03' }); // a new year starts a new block
  });

  it('is due in the last month of each block', () => {
    const months = Array.from({ length: 12 }, (_, i) => addMonths('2026-01', i));
    expect(months.filter((m) => isCheckinDueMonth('monthly', m))).toHaveLength(12);
    expect(months.filter((m) => isCheckinDueMonth('bimonthly', m))).toEqual(['2026-02', '2026-04', '2026-06', '2026-08', '2026-10', '2026-12']);
    expect(months.filter((m) => isCheckinDueMonth('quarterly', m))).toEqual(['2026-03', '2026-06', '2026-09', '2026-12']);
  });

  it('closes a block at the end of the month after its due month, month lengths and leap years included', () => {
    expect(checkinDeadline(checkinBlockOf('quarterly', '2026-11'))).toBe('2027-01-31'); // across the year end
    expect(checkinDeadline(checkinBlockOf('monthly', '2027-01'))).toBe('2027-02-28');
    expect(checkinDeadline(checkinBlockOf('monthly', '2028-01'))).toBe('2028-02-29'); // a leap year
    expect(checkinDeadline(checkinBlockOf('bimonthly', '2026-03'))).toBe('2026-05-31');
    expect(checkinDeadline(checkinBlockOf('quarterly', '2026-08'))).toBe('2026-10-31');
  });

  it('names a block in words', () => {
    expect(checkinBlockLabel('monthly', '2026-12')).toBe('December 2026');
    expect(checkinBlockLabel('bimonthly', '2026-12')).toBe('Nov–Dec 2026');
    expect(checkinBlockLabel('bimonthly', '2026-11')).toBe('Nov–Dec 2026');
    expect(checkinBlockLabel('quarterly', '2026-11')).toBe('Oct–Dec 2026');
    expect(checkinBlockLabel('quarterly', '2027-02')).toBe('Jan–Mar 2027');
  });

  it('writes a block with an en dash and never a hyphen, for every cadence and month, across a year end too (F5)', () => {
    for (const cadence of PILOT_CHECKIN) {
      for (let m = 1; m <= 12; m += 1) {
        const label = checkinBlockLabel(cadence, `2026-${String(m).padStart(2, '0')}`);
        expect(label, `${cadence} ${m}`).not.toMatch(/-/);
        expect(label.includes('–'), `${cadence} ${m}`).toBe(cadence !== 'monthly');
      }
    }
  });

  describe('what is owed (the one rule)', () => {
    it('monthly: last month and this month while unwritten, the older first', () => {
      expect(checkinOwed('monthly', '2026-12-21', [])).toEqual({ block: { first: '2026-11', last: '2026-11' }, dueMonth: '2026-11', deadline: '2026-12-31' });
      expect(checkinOwed('monthly', '2026-12-21', ['2026-11'])).toEqual({ block: { first: '2026-12', last: '2026-12' }, dueMonth: '2026-12', deadline: '2027-01-31' });
      expect(checkinOwed('monthly', '2026-12-21', ['2026-11', '2026-12'])).toBeNull();
      expect(checkinOwed('monthly', '2026-12-01', ['2026-10'])?.dueMonth).toBe('2026-11'); // October's is past its deadline and never comes back
    });

    it('lists every block owed, oldest first: monthly can owe two at once', () => {
      expect(checkinsOwed('monthly', '2026-12-28', []).map((o) => o.dueMonth)).toEqual(['2026-11', '2026-12']);
      expect(checkinsOwed('monthly', '2026-12-28', ['2026-11']).map((o) => o.dueMonth)).toEqual(['2026-12']);
      expect(checkinsOwed('monthly', '2026-12-28', ['2026-11', '2026-12'])).toEqual([]);
      expect(checkinsOwed('quarterly', '2026-12-28', [])).toEqual([checkinOwed('quarterly', '2026-12-28', [])]);
      expect(checkinsOwed('bimonthly', '2026-11-20', ['2026-09'])).toEqual([]);
    });

    it('every 2 months: owed in the due month and the month after, written in either month of the block', () => {
      expect(checkinOwed('bimonthly', '2026-11-20', [])).toEqual({ block: { first: '2026-09', last: '2026-10' }, dueMonth: '2026-10', deadline: '2026-11-30' });
      expect(checkinOwed('bimonthly', '2026-11-20', ['2026-10'])).toBeNull(); // November is not a due month
      expect(checkinOwed('bimonthly', '2026-12-21', [])).toEqual({ block: { first: '2026-11', last: '2026-12' }, dueMonth: '2026-12', deadline: '2027-01-31' });
      expect(checkinOwed('bimonthly', '2026-12-21', ['2026-11'])).toBeNull(); // a check-in in November covers Nov–Dec
      expect(checkinOwed('bimonthly', '2027-01-31', [])?.dueMonth).toBe('2026-12'); // the last day of the window
      expect(checkinOwed('bimonthly', '2027-02-01', [])).toEqual({ block: { first: '2027-01', last: '2027-02' }, dueMonth: '2027-02', deadline: '2027-03-31' });
      expect(checkinOwed('bimonthly', '2026-10-15', ['2026-07'])?.block).toEqual({ first: '2026-09', last: '2026-10' }); // July is another block
      expect(checkinOwed('bimonthly', '2026-10-15', ['2026-09'])).toBeNull();
    });

    it('quarterly: Oct–Dec is owed in December and January, and not in November', () => {
      expect(checkinOwed('quarterly', '2026-11-25', [])).toBeNull();
      expect(checkinOwed('quarterly', '2026-12-25', [])).toEqual({ block: { first: '2026-10', last: '2026-12' }, dueMonth: '2026-12', deadline: '2027-01-31' });
      expect(checkinOwed('quarterly', '2027-01-10', ['2026-10'])).toBeNull(); // written in October, it counts for the block
      expect(checkinOwed('quarterly', '2027-01-10', [])?.dueMonth).toBe('2026-12');
      expect(checkinOwed('quarterly', '2027-02-01', [])).toBeNull(); // Oct–Dec's window has shut; Jan–Mar is not due until March
      expect(checkinOwed('quarterly', '2027-01-10', ['2027-01'])?.dueMonth).toBe('2026-12'); // January's check-in is for Jan–Mar
    });

    it('leaves out a block that ended before the KPI was made', () => {
      expect(checkinOwed('monthly', '2026-12-21', [], '2026-12')?.dueMonth).toBe('2026-12');
      expect(checkinOwed('monthly', '2027-01-05', ['2027-01'], '2027-01')).toBeNull();
    });

    it('R3: asks nothing for a block that began before its cadence applies (`since`), and asks from the next whole block', () => {
      // (a) quarterly with an October check-in, changed to monthly on 21 December: November was never due, December is
      expect(checkinsOwed('monthly', '2026-12-21', ['2026-10'], checkinSince('2026-07', '2026-12')).map((o) => o.dueMonth)).toEqual(['2026-12']);
      // (b) monthly with November unwritten, changed to every 2 months on 15 December: Nov–Dec began before the change, so nothing is owed
      expect(checkinsOwed('bimonthly', '2026-12-15', [], checkinSince('2026-07', '2026-12'))).toEqual([]);
      expect(checkinOwed('bimonthly', '2027-02-10', [], checkinSince('2026-07', '2026-12'))?.block).toEqual({ first: '2027-01', last: '2027-02' }); // the next whole block
      // a cadence set in the middle of a quarter (a KPI made then, or changed then) is first asked for at the end of the next quarter
      expect(checkinOwed('quarterly', '2026-12-21', [], '2026-12')).toBeNull();
      expect(checkinOwed('quarterly', '2026-12-21', [], '2026-10')?.dueMonth).toBe('2026-12'); // set in the block's first month: owed
      expect(checkinOwed('quarterly', '2027-03-25', [], '2026-12')?.block).toEqual({ first: '2027-01', last: '2027-03' });
    });

    it('takes the later of the month made and the month the cadence was set; none stored is the month made', () => {
      expect(checkinSince('2026-07', null)).toBe('2026-07');
      expect(checkinSince('2026-07', undefined)).toBe('2026-07');
      expect(checkinSince('2026-07', '2026-12')).toBe('2026-12');
      expect(checkinSince('2026-12', '2026-07')).toBe('2026-12');
    });
  });
});
