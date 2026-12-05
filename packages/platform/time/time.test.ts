import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMs,
  addWorkingDays,
  daysBetween,
  type IsoDate,
  type IsoInstant,
  isIsoDate,
  isIsoInstant,
  istClock,
  istDate,
  istEndUtc,
  istStartUtc,
  lastWorkingDay,
  nextUtcMidnight,
  nowUtc,
} from './index';

const DAY_MS = 86_400_000;
const MIN_MS = Date.UTC(1970, 0, 1);
const MAX_MS = Date.UTC(2200, 0, 1);
const D = (s: string) => s as IsoDate;
const I = (s: string) => s as IsoInstant;

const instants = fc.integer({ min: MIN_MS, max: MAX_MS }).map((ms) => nowUtc(() => ms));
const dates = fc.integer({ min: 0, max: Math.floor(MAX_MS / DAY_MS) }).map((day) => D(new Date(day * DAY_MS).toISOString().slice(0, 10)));
const months = fc.tuple(fc.integer({ min: 1970, max: 2199 }), fc.integer({ min: 1, max: 12 })).map(([y, m]) => `${y}-${String(m).padStart(2, '0')}`);

// The time-zone database as an independent oracle: Asia/Kolkata has been UTC+05:30 since 1945.
const kolkata = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  weekday: 'short',
  hourCycle: 'h23',
});
function oracle(at: IsoInstant) {
  const p = Object.fromEntries(kolkata.formatToParts(Date.parse(at)).map((x) => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    minuteOfDay: Number(p.hour) * 60 + Number(p.minute),
    weekday: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday ?? '') + 1,
  };
}
const weekday = (d: IsoDate) => ((new Date(`${d}T00:00:00.000Z`).getUTCDay() + 6) % 7) + 1;
const isWorking = (d: IsoDate, holidays: readonly IsoDate[]) => weekday(d) <= 5 && !holidays.includes(d);

describe('platform/time golden values', () => {
  it('splits IST days at 18:30 UTC', () => {
    expect(istDate(I('2027-01-03T18:29:59.999Z'))).toBe('2027-01-03');
    expect(istDate(I('2027-01-03T18:30:00.000Z'))).toBe('2027-01-04');
    expect(istDate(I('2027-01-04T03:30:00.000Z'))).toBe('2027-01-04');
    expect(istStartUtc(D('2027-01-04'))).toBe('2027-01-03T18:30:00.000Z');
    expect(istEndUtc(D('2027-01-04'))).toBe('2027-01-04T18:29:59.999Z');
  });

  it('crosses month ends, the year end and leap days', () => {
    expect(addDays(D('2026-12-31'), 1)).toBe('2027-01-01');
    expect(addDays(D('2028-02-28'), 1)).toBe('2028-02-29');
    expect(addDays(D('2027-02-28'), 1)).toBe('2027-03-01');
    expect(addDays(D('2027-03-01'), -1)).toBe('2027-02-28');
    expect(daysBetween(D('2027-01-01'), D('2027-03-01'))).toBe(59);
    expect(daysBetween(D('2027-03-01'), D('2027-01-01'))).toBe(-59);
  });

  it('finds the last working day of a month', () => {
    expect(lastWorkingDay('2027-01', [])).toBe('2027-01-29'); // the 31st is a Sunday
    expect(lastWorkingDay('2027-01', [D('2027-01-29')])).toBe('2027-01-28');
    expect(lastWorkingDay('2027-02', [])).toBe('2027-02-26');
    expect(lastWorkingDay('2027-12', [])).toBe('2027-12-31'); // a Friday
    expect(() => lastWorkingDay('2027-13', [])).toThrow(RangeError);
  });

  it('adds working days over weekends and holidays', () => {
    expect(addWorkingDays(D('2027-01-01'), 1, [])).toBe('2027-01-04'); // Friday → Monday
    expect(addWorkingDays(D('2027-01-04'), -1, [])).toBe('2027-01-01');
    expect(addWorkingDays(D('2027-01-01'), 1, [D('2027-01-04')])).toBe('2027-01-05');
    expect(addWorkingDays(D('2027-01-02'), 0, [])).toBe('2027-01-02');
  });

  it('gives the next D1 quota reset, 05:30 IST', () => {
    expect(nextUtcMidnight(I('2027-01-04T03:30:00.000Z'))).toBe('2027-01-05T00:00:00.000Z');
    expect(nextUtcMidnight(I('2027-01-04T00:00:00.000Z'))).toBe('2027-01-05T00:00:00.000Z');
    expect(nextUtcMidnight(I('2027-01-04T23:59:59.999Z'))).toBe('2027-01-05T00:00:00.000Z');
    expect(istClock(nextUtcMidnight(I('2027-01-04T03:30:00.000Z'))).minuteOfDay).toBe(5 * 60 + 30);
  });

  it('reads the IST wall clock for the 03:25 quiet period', () => {
    expect(istClock(I('2027-01-03T21:55:00.000Z'))).toEqual({ date: '2027-01-04', minuteOfDay: 3 * 60 + 25, weekday: 1 });
    expect(istClock(I('2027-01-03T18:29:59.999Z'))).toEqual({ date: '2027-01-03', minuteOfDay: 1439, weekday: 7 });
  });

  it('moves instants by milliseconds', () => {
    expect(addMs(I('2027-01-04T03:30:00.000Z'), 8 * 3_600_000)).toBe('2027-01-04T11:30:00.000Z');
    expect(addMs(I('2027-01-04T03:30:00.000Z'), -55_000)).toBe('2027-01-04T03:29:05.000Z');
    expect(nowUtc(() => Date.UTC(2027, 0, 4, 3, 30))).toBe('2027-01-04T03:30:00.000Z');
  });

  it('accepts only real dates and UTC instants with milliseconds', () => {
    for (const ok of ['2027-01-04', '2028-02-29', '1970-01-01']) expect(isIsoDate(ok), ok).toBe(true);
    for (const bad of ['2027-02-29', '2027-02-30', '2027-13-01', '2027-00-10', '2027-1-04', '0050-01-01', '2027-01-04T00:00:00.000Z', ''])
      expect(isIsoDate(bad), bad).toBe(false);
    for (const ok of ['2027-01-04T03:30:00.000Z', '2028-02-29T23:59:59.999Z']) expect(isIsoInstant(ok), ok).toBe(true);
    for (const bad of ['2027-01-04T03:30:00Z', '2027-01-04T03:30:00.000+05:30', '2027-02-30T00:00:00.000Z', '2027-01-04T24:00:00.000Z', '2027-01-04'])
      expect(isIsoInstant(bad), bad).toBe(false);
  });

  it('refuses fractional day counts and malformed input', () => {
    expect(() => addDays(D('2027-01-04'), 0.5)).toThrow(RangeError);
    expect(() => addWorkingDays(D('2027-01-04'), 1.5, [])).toThrow(RangeError);
    expect(() => addDays(D('2027-02-30'), 1)).toThrow(RangeError);
    expect(() => istDate(I('yesterday'))).toThrow(RangeError);
  });
});

describe('platform/time properties', () => {
  it('istDate and istClock agree with the time-zone database', () => {
    fc.assert(
      fc.property(instants, (at) => {
        const want = oracle(at);
        expect(istDate(at)).toBe(want.date);
        expect(istClock(at)).toEqual(want);
      }),
      { numRuns: 2000 },
    );
  });

  it('every instant lies within its IST day, and IST days tile time', () => {
    fc.assert(
      fc.property(instants, (at) => {
        const d = istDate(at);
        expect(istStartUtc(d) <= at && at <= istEndUtc(d)).toBe(true);
        expect(istDate(istStartUtc(d))).toBe(d);
        expect(istDate(istEndUtc(d))).toBe(d);
        expect(addMs(istEndUtc(d), 1)).toBe(istStartUtc(addDays(d, 1)));
      }),
    );
  });

  it('addDays and daysBetween are inverse', () => {
    fc.assert(
      fc.property(dates, fc.integer({ min: -3000, max: 3000 }), (d, n) => {
        const moved = addDays(d, n);
        expect(isIsoDate(moved)).toBe(true);
        expect(daysBetween(d, moved)).toBe(n);
        expect(addDays(moved, -n)).toBe(d);
      }),
    );
  });

  it('lastWorkingDay is the latest working day in its month', () => {
    fc.assert(
      fc.property(months, fc.array(fc.integer({ min: 1, max: 31 }), { maxLength: 6 }), (month, holidayDays) => {
        const holidays = holidayDays.map((n) => D(`${month}-${String(n).padStart(2, '0')}`)).filter((h) => isIsoDate(h));
        const last = lastWorkingDay(month, holidays);
        expect(last.startsWith(`${month}-`)).toBe(true);
        expect(isWorking(last, holidays)).toBe(true);
        for (let d = addDays(last, 1); d.startsWith(month); d = addDays(d, 1)) expect(isWorking(d, holidays)).toBe(false);
      }),
    );
  });

  it('addWorkingDays lands on a working day exactly n working days away', () => {
    fc.assert(
      fc.property(dates, fc.integer({ min: -40, max: 40 }), fc.array(fc.integer({ min: -60, max: 60 }), { maxLength: 8 }), (d, n, offsets) => {
        const holidays = offsets.map((o) => addDays(d, o));
        const result = addWorkingDays(d, n, holidays);
        if (n === 0) {
          expect(result).toBe(d);
          return;
        }
        expect(isWorking(result, holidays)).toBe(true);
        const step = Math.sign(n);
        let count = 0;
        for (let x = d; x !== result; ) {
          x = addDays(x, step);
          if (isWorking(x, holidays)) count++;
        }
        expect(count).toBe(Math.abs(n));
      }),
    );
  });

  it('nextUtcMidnight is the first UTC midnight after the instant', () => {
    fc.assert(
      fc.property(instants, (at) => {
        const next = nextUtcMidnight(at);
        expect(next.endsWith('T00:00:00.000Z')).toBe(true);
        expect(Date.parse(next) > Date.parse(at)).toBe(true);
        expect(Date.parse(next) - Date.parse(at) <= DAY_MS).toBe(true);
      }),
    );
  });
});
