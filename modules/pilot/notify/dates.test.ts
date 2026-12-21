// The reminders' date rules (P12, decision 10) as pure functions: working days, the 25th, the 1st of the month after, and the last call
// 5 days before a deadline, moved to the Friday before when it falls on a weekend. Weekdays checked against a calendar.
import { describe, expect, it } from 'vitest';
import { checkinDueOn, isWorkingDay, lastCallOn, ratingDueOn, weekdayOf } from './dates.ts';

describe('working days', () => {
  it('are Monday to Friday', () => {
    expect(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'].map(isWorkingDay)).toEqual([true, true, true, true, true, false, false]);
    expect(weekdayOf('2026-12-21')).toBe(1); // Monday
    expect(weekdayOf('2026-12-27')).toBe(7); // Sunday
  });
});

describe('the last call', () => {
  it('is 5 days before the deadline', () => {
    expect(lastCallOn('2026-11-30')).toBe('2026-11-25'); // Wednesday
    expect(lastCallOn('2027-01-31')).toBe('2027-01-26'); // Tuesday
  });

  it('moves to the Friday before when it falls on a Saturday or a Sunday', () => {
    expect(lastCallOn('2026-12-31')).toBe('2026-12-25'); // 26 December is a Saturday
    expect(lastCallOn('2027-04-30')).toBe('2027-04-23'); // 25 April is a Sunday
    expect(lastCallOn('2027-01-01')).toBe('2026-12-25'); // 27 December is a Sunday
  });

  it('counts across month ends and a leap day', () => {
    expect(lastCallOn('2028-02-29')).toBe('2028-02-24'); // a Thursday: 2028 has a 29 February
    expect(lastCallOn('2027-03-03')).toBe('2027-02-26'); // 26 February 2027, a Friday: no leap day
    expect(lastCallOn('2028-03-03')).toBe('2028-02-25'); // 27 February 2028 is a Sunday, so the Friday before (the 29th is counted)
  });
});

describe('the start of a reminder', () => {
  it('is the 25th of the due month for a check-in', () => {
    expect(checkinDueOn('2026-11')).toBe('2026-11-25');
    expect(checkinDueOn('2027-02')).toBe('2027-02-25');
  });

  it('is the 1st of the month after the period ends for a rating, whatever the period', () => {
    expect(ratingDueOn('2026-11')).toBe('2026-12-01');
    expect(ratingDueOn('2026-Q4')).toBe('2027-01-01');
    expect(ratingDueOn('2026-H1')).toBe('2026-07-01');
    expect(ratingDueOn('2026')).toBe('2027-01-01');
  });

  it('is nothing for an id that is no period', () => {
    expect(ratingDueOn('2026-13')).toBeNull();
    expect(ratingDueOn('nonsense')).toBeNull();
  });
});
