import { describe, expect, it } from 'vitest';
import { civil, dayNumber, isoDate, isoWeekday, lastWorkingDay, parseIsoDate, performanceYear, resolveDateRule } from './calendar.ts';
import { COMPANY_SETTINGS_SEED } from './companySettings.ts';

const d = (iso: string) => parseIsoDate(iso);

describe('day numbers', () => {
  it('counts from 1970-01-01 and round-trips every day from 1999 to 2031', () => {
    expect(dayNumber(1970, 1, 1)).toBe(0);
    for (let n = dayNumber(1999, 1, 1); n <= dayNumber(2031, 12, 31); n++) {
      const { year, month, day } = civil(n);
      expect(dayNumber(year, month, day)).toBe(n);
    }
    expect(isoDate(dayNumber(2028, 2, 29))).toBe('2028-02-29');
  });

  it('gives ISO weekdays, Monday = 1', () => {
    expect(isoWeekday(0)).toBe(4); // a Thursday
    expect(isoWeekday(d('2027-04-01'))).toBe(4);
    expect(isoWeekday(d('2027-04-05'))).toBe(1);
    expect(isoWeekday(d('2027-10-31'))).toBe(7);
  });
});

describe('performanceYear (CFG-001 to CFG-003, from Company settings)', () => {
  it('cuts the seed calendar into April–March, H1 to 30 September, calendar quarters and Monday weeks', () => {
    const y = performanceYear(COMPANY_SETTINGS_SEED.calendar, 2027);
    expect([isoDate(y.full.start), isoDate(y.full.end)]).toEqual(['2027-04-01', '2028-03-31']);
    expect(isoDate(y.h1.end)).toBe('2027-09-30');
    expect(y.quarters.map((q) => isoDate(q.start))).toEqual(['2027-04-01', '2027-07-01', '2027-10-01', '2028-01-01']);
    expect(y.months).toHaveLength(12);
    expect(isoDate(y.months[10]?.end ?? 0)).toBe('2028-02-29');
    expect(isoDate(y.weeks[0]?.start ?? 0)).toBe('2027-04-05');
    expect(y.weeks.every((w) => isoWeekday(w.start) === 1 && w.end === w.start + 6)).toBe(true);
  });

  it('assumes nothing about April (D5)', () => {
    const y = performanceYear({ ...COMPANY_SETTINGS_SEED.calendar, performanceYearStartMonth: 1, midYearEndMonth: 7 }, 2028);
    expect([isoDate(y.full.start), isoDate(y.full.end), isoDate(y.h1.end)]).toEqual(['2028-01-01', '2028-12-31', '2028-07-31']);
  });
});

describe('resolveDateRule', () => {
  const october = { start: d('2027-10-01'), end: d('2027-10-31') };
  it('resolves period anchors and offsets', () => {
    expect(resolveDateRule('period_start', october, false)).toEqual({ anchor: 'period', day: d('2027-10-01') });
    expect(resolveDateRule('period_end-45d', october, false)).toEqual({ anchor: 'period', day: d('2027-09-16') });
    expect(resolveDateRule('period_end+1d', october, false)).toEqual({ anchor: 'period', day: d('2027-11-01') });
  });
  it('takes the last working day, Monday to Friday (CFG-007)', () => {
    expect(isoDate(lastWorkingDay(october))).toBe('2027-10-29');
    expect(resolveDateRule('last_working_day', october, false)).toEqual({ anchor: 'period', day: d('2027-10-29') });
  });
  it('keeps release-anchored days relative, and weekday rules for weekly periods only', () => {
    expect(resolveDateRule('release_on+3d', october, false)).toEqual({ anchor: 'release', day: 3 });
    expect(resolveDateRule('wed', october, false)).toBe('weekday_outside_weekly');
    const week = { start: d('2027-10-04'), end: d('2027-10-10') };
    expect(resolveDateRule('wed', week, true)).toEqual({ anchor: 'period', day: d('2027-10-06') });
  });
});
