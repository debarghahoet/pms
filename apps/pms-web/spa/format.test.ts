// 09 §9.4's formats, in IST whatever the machine's zone: the tests below run in any TZ.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  daysBetween,
  formatDate,
  formatDateEnds,
  formatDateRange,
  formatDateTime,
  formatEventDate,
  formatMeetingWhen,
  formatPeriod,
  formatTime,
  isBusinessDate,
  istDateOf,
  istToday,
} from './format.ts';

afterEach(() => vi.useRealTimers());

describe('IST business dates (08 §7.1)', () => {
  it("is IST's date, not UTC's: 00:30 IST is already the next day", () => {
    expect(istToday(Date.parse('2027-02-23T19:00:00.000Z'))).toBe('2027-02-24'); // 00:30 IST
    expect(istToday(Date.parse('2027-02-23T18:29:59.999Z'))).toBe('2027-02-23'); // 23:59 IST
    expect(istDateOf('2026-12-31T18:30:00.000Z')).toBe('2027-01-01');
  });

  it('reads the clock when no time is given', () => {
    vi.useFakeTimers({ now: Date.parse('2027-02-23T19:00:00.000Z'), toFake: ['Date'] });
    expect(istToday()).toBe('2027-02-24');
  });

  it('knows a real date from a look-alike', () => {
    expect(isBusinessDate('2027-02-28')).toBe(true);
    expect(isBusinessDate('2028-02-29')).toBe(true);
    for (const date of ['2027-02-29', '2027-13-01', '2027-2-1', '', '24/02/2027']) expect(isBusinessDate(date), date).toBe(false);
  });

  it('counts whole days between dates, across months and years', () => {
    expect(daysBetween('2027-02-24', '2027-03-03')).toBe(7);
    expect(daysBetween('2027-03-03', '2027-02-24')).toBe(-7);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(() => daysBetween('2027-02-30', '2027-03-01')).toThrow(RangeError);
  });
});

describe("09 §9.4's formats", () => {
  it('writes a date as weekday, day and month, with the year only when it is not the current one', () => {
    const today = '2027-02-24';
    expect(formatDate('2027-02-26', { today })).toBe('Fri 26 Feb');
    expect(formatDate('2027-12-31', { today })).toBe('Fri 31 Dec');
    expect(formatDate('2026-12-12', { today })).toBe('Sat 12 Dec 2026');
    expect(formatDate('2028-01-03', { today })).toBe('Mon 3 Jan 2028');
  });

  it('writes the two ends of a range together, with the year on both or on neither', () => {
    expect(formatDateEnds('2026-12-20', '2027-01-03', { today: '2026-12-17' })).toEqual(['Sun 20 Dec 2026', 'Sun 3 Jan 2027']);
    expect(formatDateEnds('2026-12-20', '2026-12-31', { today: '2026-12-17' })).toEqual(['Sun 20 Dec', 'Thu 31 Dec']);
  });

  it('writes a range with the year on neither end when both are in the current year, else on both', () => {
    expect(formatDateRange('2026-07-01', '2026-12-31', { today: '2026-12-17' })).toBe('Wed 1 Jul to Thu 31 Dec');
    expect(formatDateRange('2026-01-01', '2026-06-30', { today: '2026-12-17' })).toBe('Thu 1 Jan to Tue 30 Jun');
    expect(formatDateRange('2026-01-01', '2026-06-30', { today: '2027-01-05' })).toBe('Thu 1 Jan 2026 to Tue 30 Jun 2026');
    expect(formatDateRange('2026-07-01', '2027-06-30', { today: '2026-12-17' })).toBe('Wed 1 Jul 2026 to Wed 30 Jun 2027');
  });

  it("writes a meeting's day and time as one form", () => {
    expect(formatMeetingWhen('Fri 25 Dec', '10:30')).toBe('Fri 25 Dec, 10:30 IST');
    expect(formatMeetingWhen('Tomorrow', '15:30')).toBe('Tomorrow, 15:30 IST');
    expect(formatMeetingWhen('Fri 25 Dec', null)).toBe('Fri 25 Dec');
  });

  it('writes times 24-hour in IST, with the zone', () => {
    expect(formatTime('2027-02-24T05:12:00.000Z')).toBe('10:42 IST');
    expect(formatTime('2027-02-23T19:00:00.000Z')).toBe('00:30 IST');
    expect(formatTime('2027-03-02T11:10:00.000Z')).toBe('16:40 IST');
  });

  it('writes an instant as its IST date and time, the date as every date is written', () => {
    expect(formatDateTime('2027-03-02T11:10:00.000Z', { today: '2027-02-24' })).toBe('Tue 2 Mar 16:40 IST');
    expect(formatDateTime('2027-02-23T19:00:00.000Z', { today: '2027-02-24' })).toBe('Wed 24 Feb 00:30 IST');
    expect(formatDateTime('2027-02-23T19:00:00.000Z', { today: '2026-12-16' })).toBe('Wed 24 Feb 2027 00:30 IST');
  });

  it('writes the day of an event short: no time or zone, the year only outside the current one', () => {
    expect(formatEventDate('2026-12-10T09:30:00.000Z', { today: '2026-12-16' })).toBe('Thu 10 Dec');
    expect(formatEventDate('2026-12-10T19:00:00.000Z', { today: '2026-12-16' })).toBe('Fri 11 Dec'); // IST date of the instant
    expect(formatEventDate('2025-12-10T09:30:00.000Z', { today: '2026-12-16' })).toBe('Wed 10 Dec 2025');
  });

  it('refuses what is not a date', () => {
    expect(() => formatDate('2027-02-30')).toThrow(RangeError);
  });

  it("writes a month's period as month and year, and any other period as its key", () => {
    expect(formatPeriod('2027-02')).toBe('February 2027');
    expect(formatPeriod('2026-12')).toBe('December 2026');
    expect(formatPeriod('FY2027-Q1')).toBe('FY2027-Q1');
  });
});

describe('one month abbreviation on every screen', () => {
  it('writes September as "Sep" in dates, as the charts do, whatever the runtime\'s locale data says ("Sept")', () => {
    expect(formatDate('2026-09-14', { today: '2026-12-16' })).toBe('Mon 14 Sep');
    expect(formatDate('2026-09-09', { today: '2026-12-16' })).toBe('Wed 9 Sep');
    const months = Array.from({ length: 12 }, (_, i) => formatDate(`2026-${String(i + 1).padStart(2, '0')}-10`, { today: '2026-12-16' }).split(' ')[2]);
    expect(months).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
  });
});
