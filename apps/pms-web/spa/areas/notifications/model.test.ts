// The inbox's pure parts: the views, each kind's sentence (from numbers only), the line under it, and how long ago is said.
import type { PilotNotification } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { NOTIFICATIONS as COPY } from './copy.ts';
import { item, minutesAgo, NOW_ISO } from './fixtures.ts';
import { glyphOf, isUnread, metaOf, notificationsHref, notificationsSearch, relativeTime, urgencyOf, viewOf } from './model.ts';

const NOW = Date.parse(NOW_ISO);
const ago = minutesAgo;

describe('the views', () => {
  const unread = item(1, 'rating_due', 5);
  const read = item(2, 'checkin_due', 10, { readAt: ago(1) as PilotNotification['readAt'] });
  const done = item(3, 'checkin_last_call', 20, { done: true });
  const items = [unread, read, done];

  it('counts an item as unread when it is not read and not done', () => {
    expect([unread, read, done].map(isUnread)).toEqual([true, false, false]);
  });

  it('shows the unread ones in Unread and every one, in the order they came, in All', () => {
    expect(viewOf(items, 'unread')).toEqual([unread]);
    expect(viewOf(items, 'all')).toEqual(items);
  });

  it('keeps the view in the address, Unread being the page\'s own address, and ignores anything else', () => {
    expect(notificationsHref('unread')).toBe('/notifications');
    expect(notificationsHref('all')).toBe('/notifications?show=all');
    expect(notificationsSearch({ show: 'all' })).toEqual({ show: 'all' });
    expect(notificationsSearch({ show: 'nonsense' })).toEqual({ show: undefined });
  });
});

describe('what an item says', () => {
  it('draws each kind\'s sentence from its numbers: the count, the period and no name, title or text', () => {
    expect(COPY.sentence.rating_due(item(1, 'rating_due', 1))).toBe('Rate 3 KPIs for November 2026');
    expect(COPY.sentence.rating_last_call(item(1, 'rating_last_call', 1, { count: 1 }))).toBe('Last call to rate 1 KPI for November 2026');
    expect(COPY.sentence.checkin_due(item(1, 'checkin_due', 1))).toBe('Write your check-in for 3 KPIs, up to November 2026');
    expect(COPY.sentence.checkin_last_call(item(1, 'checkin_last_call', 1, { count: 2, month: '2026-12' }))).toBe('Last call to write your check-in for 2 KPIs, up to December 2026');
    // two reminders for different due months never read the same
    expect(COPY.sentence.checkin_due(item(1, 'checkin_due', 1, { month: '2026-10' }))).not.toBe(COPY.sentence.checkin_due(item(1, 'checkin_due', 1, { month: '2026-11' })));
    expect(COPY.sentence.self_feedback_asked()).toBe('Your manager asked for your self feedback');
  });

  it('still reads when an item kept no count or period', () => {
    expect(COPY.sentence.rating_due(item(1, 'rating_due', 1, { count: 0, periodId: null }))).toBe("Rate your team's KPIs for this period");
    expect(COPY.sentence.checkin_due(item(1, 'checkin_due', 1, { count: 0, month: null }))).toBe('Write your check-in for your KPIs');
  });

  it('gives a kind its glyph, a done item the ticked circle, and an open last call the amber', () => {
    expect(glyphOf(item(1, 'rating_due', 1))).toBe('clipboard');
    expect(glyphOf(item(1, 'checkin_due', 1))).toBe('calendar');
    expect(glyphOf(item(1, 'self_feedback_asked', 1))).toBe('message');
    expect(glyphOf(item(1, 'rating_due', 1, { done: true }))).toBe('check-circle');
    expect(urgencyOf(item(1, 'rating_last_call', 1))).toBe('soon');
    expect(urgencyOf(item(1, 'checkin_last_call', 1))).toBe('soon');
    expect(urgencyOf(item(1, 'checkin_last_call', 1, { done: true }))).toBeNull();
    expect(urgencyOf(item(1, 'checkin_due', 1))).toBeNull();
  });
});

describe('the test clock', () => {
  it('works out an instant from minutes before now, by hand', () => {
    expect(minutesAgo(0)).toBe(NOW_ISO);
    expect(minutesAgo(90)).toBe('2026-12-09T04:00:00.000Z');
    expect(minutesAgo(20 * 24 * 60)).toBe('2026-11-19T05:30:00.000Z');
    expect(minutesAgo(5 * 60 + 30 + 9 * 24 * 60)).toBe('2026-11-30T00:00:00.000Z');
  });
});

describe('when, and how long ago', () => {
  it('says it as a person does: just now, minutes, hours, yesterday, days, then the date', () => {
    expect(relativeTime(ago(0), NOW)).toBe('Just now');
    expect(relativeTime(ago(1), NOW)).toBe('1 minute ago');
    expect(relativeTime(ago(59), NOW)).toBe('59 minutes ago');
    expect(relativeTime(ago(60), NOW)).toBe('1 hour ago');
    expect(relativeTime(ago(5 * 60), NOW)).toBe('5 hours ago');
    expect(relativeTime(ago(26 * 60), NOW)).toBe('Yesterday');
    expect(relativeTime(ago(3 * 24 * 60), NOW)).toBe('3 days ago');
    expect(relativeTime(ago(20 * 24 * 60), NOW)).toBe('Thu 19 Nov'); // from a week on, the date, as every date is written
  });

  it('puts "Done" first on a done item and leaves out its deadline, and shows an open reminder\'s deadline once', () => {
    expect(metaOf(item(1, 'rating_due', 120), NOW)).toBe('2 hours ago · Due Thu 31 Dec');
    expect(metaOf(item(1, 'rating_due', 120, { done: true }), NOW)).toBe('Done · 2 hours ago');
    expect(metaOf(item(1, 'self_feedback_asked', 3), NOW)).toBe('3 minutes ago');
  });
});
