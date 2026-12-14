// @vitest-environment node
// My team's pure helpers: which people the table shows and in what order, how much needs a look, the attention rows, tenure and the addresses.
import { attentionTotal, type WsTeamAttentionItem, type WsTeamMember } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { PERSON, TEAM } from './copy.ts';
import { attentionRows, attentionText, firstPoint, latestPoint, memberNeedsAttention, paceText, peopleFor, personMeta, sortedPeople, tenureOf, trendOf, whenText } from './model.ts';
import { personHref, personSearch, teamHref, teamSearch } from './route.ts';

const NONE = { checkinsOverdue: 0, goalsNotUpdated: 0, reviewsWaiting: 0, actionsOverdue: 0, goalsAtRisk: 0, targetsBehind: 0 };
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const member = (n: number, name: string, over: Partial<WsTeamMember> = {}): WsTeamMember => ({
  person: { id: id(n), displayName: name, designation: null, department: null },
  direct: true,
  goals: 0,
  goalProgress: null,
  targets: 0,
  targetAchievement: null,
  oneOnOnesHeld: 0,
  lastOneOnOneOn: null,
  nextOneOnOneOn: null,
  lastCheckinOn: null,
  feedbackReceived: 0,
  reviewStage: null,
  attention: NONE,
  ...over,
});

const PEOPLE = [
  member(1, 'Tech Engineer 03'),
  member(2, 'Tech Engineer 01', { attention: { ...NONE, goalsNotUpdated: 2 } }),
  member(3, 'Tech Manager C', { direct: false }),
  member(4, 'Tech Engineer 02', { attention: { ...NONE, actionsOverdue: 1 } }),
];

describe('the people table', () => {
  it('shows everyone, only direct reports, or only those who need a look', () => {
    expect(peopleFor(PEOPLE, undefined)).toHaveLength(4);
    expect(peopleFor(PEOPLE, 'direct').map((m) => m.person.displayName)).toEqual(['Tech Engineer 03', 'Tech Engineer 01', 'Tech Engineer 02']);
    expect(peopleFor(PEOPLE, 'attention').map((m) => m.person.displayName)).toEqual(['Tech Engineer 01', 'Tech Engineer 02']);
  });

  it('puts those who need a look first, then orders by name', () => {
    expect(sortedPeople(PEOPLE).map((m) => m.person.displayName)).toEqual(['Tech Engineer 01', 'Tech Engineer 02', 'Tech Engineer 03', 'Tech Manager C']);
  });

  it('adds up what needs a look', () => {
    expect(attentionTotal({ ...NONE, checkinsOverdue: 1, goalsNotUpdated: 2, reviewsWaiting: 1, actionsOverdue: 3, goalsAtRisk: 1, targetsBehind: 2 })).toBe(10);
    expect(memberNeedsAttention(PEOPLE[0]!)).toBe(false);
    expect(memberNeedsAttention(PEOPLE[1]!)).toBe(true);
    // a goal at risk or a target behind pace is attention, as on a person's page and on Home
    expect(memberNeedsAttention(member(9, 'Tech Engineer 09', { attention: { ...NONE, goalsAtRisk: 1 } }))).toBe(true);
    expect(memberNeedsAttention(member(9, 'Tech Engineer 09', { attention: { ...NONE, targetsBehind: 1 } }))).toBe(true);
  });
});

describe('the attention rows', () => {
  const item = (kind: WsTeamAttentionItem['kind'], count: number): WsTeamAttentionItem => ({ kind, person: { id: id(2), displayName: 'Tech Engineer 01' }, count });

  it('says each kind with its count agreeing with its unit', () => {
    expect(attentionText(item('checkins_overdue', 1))).toBe('1 check-in overdue');
    expect(attentionText(item('checkins_overdue', 3))).toBe('3 check-ins overdue');
    expect(attentionText(item('goals_not_updated', 1))).toBe('1 goal not updated');
    expect(attentionText(item('goals_not_updated', 2))).toBe('2 goals not updated');
    expect(attentionText(item('goals_at_risk', 1))).toBe('1 goal at risk or off track');
    expect(attentionText(item('targets_behind', 2))).toBe('2 targets behind pace');
    expect(attentionText(item('reviews_waiting', 1))).toBe('Manager review waiting');
    expect(attentionText(item('actions_overdue', 1))).toBe('1 action item overdue');
    expect(attentionText(item('actions_overdue', 4))).toBe('4 action items overdue');
  });

  it('opens the person at the quarter, and marks only what is overdue', () => {
    const rows = attentionRows([item('goals_not_updated', 2), item('actions_overdue', 1), item('checkins_overdue', 1), item('reviews_waiting', 1)], '2026-Q3');
    expect(rows.map((r) => [r.kind, r.href, r.urgency])).toEqual([
      ['goals_not_updated', `/team/${id(2)}?period=2026-Q3`, null],
      ['actions_overdue', `/team/${id(2)}?period=2026-Q3`, 'overdue'],
      ['checkins_overdue', `/team/${id(2)}?period=2026-Q3`, 'overdue'],
      ['reviews_waiting', `/team/${id(2)}?period=2026-Q3`, null],
    ]);
    expect(rows[0]?.title).toBe('Tech Engineer 01');
    expect(attentionRows([item('goals_not_updated', 2)], undefined)[0]?.href).toBe(`/team/${id(2)}`);
  });
});

describe('the weekly series', () => {
  it('finds the first and latest points that have a value', () => {
    const weeks = ['2026-11-18', '2026-11-25', '2026-12-02', '2026-12-09'];
    expect(firstPoint(weeks, [null, 40, 44, null])).toEqual({ date: '2026-11-25', value: 40 });
    expect(latestPoint(weeks, [null, 40, 44, null])).toEqual({ date: '2026-12-02', value: 44 });
    expect(firstPoint(weeks, [null, null, null, null])).toBeNull();
    expect(latestPoint([], [])).toBeNull();
  });

  it('gives a sparkline only two or more values', () => {
    expect(trendOf([null, 40, null])).toEqual([]);
    expect(trendOf([null, 40, 44])).toEqual([40, 44]);
  });
});

describe('tenure and dates', () => {
  it('counts whole years and months to today, and nothing for a day not yet come or not known', () => {
    expect(tenureOf('2025-02-10', '2026-12-09')).toEqual({ years: 1, months: 9 });
    expect(tenureOf('2025-02-09', '2026-12-09')).toEqual({ years: 1, months: 10 });
    expect(tenureOf('2026-12-01', '2026-12-09')).toEqual({ years: 0, months: 0 });
    expect(tenureOf('2026-12-10', '2026-12-09')).toBeNull();
    expect(tenureOf(null, '2026-12-09')).toBeNull();
  });

  it('says tenure with its units agreeing', () => {
    expect(PERSON.tenure(1, 1)).toBe('1 year 1 month here');
    expect(PERSON.tenure(2, 0)).toBe('2 years here');
    expect(PERSON.tenure(0, 5)).toBe('5 months here');
    expect(PERSON.tenure(0, 0)).toBe('Joined this month');
  });

  it('writes the person page\'s header line from what is on record, leaving out what is not', () => {
    const base = { today: '2026-12-09', joinedOn: '2025-02-10' };
    expect(personMeta({ ...base, person: { id: id(1), displayName: 'A', designation: 'Software Engineer', department: { id: id(2), name: 'Tech' } } })).toBe('Software Engineer · Tech · 1 year 9 months here');
    expect(personMeta({ ...base, joinedOn: null, person: { id: id(1), displayName: 'A', designation: null, department: { id: id(2), name: 'Tech' } } })).toBe('Tech');
  });

  it('names a date as Today or Tomorrow, else in the dense form', () => {
    expect(whenText('2026-12-09', '2026-12-09')).toBe(TEAM.dates.today);
    expect(whenText('2026-12-10', '2026-12-09')).toBe(TEAM.dates.tomorrow);
    expect(whenText('2026-12-18', '2026-12-09')).toBe('Fri 18 Dec');
  });

  it('says a target\'s pace, and "not started" before its period begins', () => {
    expect(paceText('behind')).toBe('Behind pace');
    expect(paceText('on_pace')).toBe('On pace');
    expect(paceText(null)).toBe('Not started');
  });
});

describe('the addresses', () => {
  it('keeps what the address holds and drops what it does not understand', () => {
    expect(teamSearch({ period: '2026-Q3', show: 'direct', person: id(2) })).toEqual({ period: '2026-Q3', show: 'direct', person: id(2) });
    expect(teamSearch({ period: 'month', show: 'everyone', person: 'someone' })).toEqual({ period: undefined, show: undefined, person: undefined });
    expect(teamSearch({ period: '2026-Q5' }).period).toBeUndefined();
    expect(personSearch({ period: '2026-Q1' })).toEqual({ period: '2026-Q1' });
    expect(personSearch({ period: 'quarter' })).toEqual({ period: undefined });
  });

  it('writes the address of the page and of a person, leaving the current quarter and "everyone" out', () => {
    expect(teamHref({})).toBe('/team');
    expect(teamHref({ period: '2026-Q3', show: 'attention' })).toBe('/team?period=2026-Q3&show=attention');
    expect(teamHref({ person: id(2) })).toBe(`/team?person=${id(2)}`);
    expect(personHref(id(2))).toBe(`/team/${id(2)}`);
    expect(personHref(id(2), '2026-Q3')).toBe(`/team/${id(2)}?period=2026-Q3`);
  });
});
