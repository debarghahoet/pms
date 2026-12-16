// My team's contract: the quarter is Home's, the lists are capped, and nothing carries words.
import { describe, expect, it } from 'vitest';
import { attentionKinds, attentionTotal, moreAttention, needsAttention } from './ws-attention.ts';
import {
  WS_TEAM_ATTENTION_MAX,
  WS_TEAM_ENDPOINTS,
  WS_TEAM_GOALS_MAX,
  WS_TEAM_GRADES_MAX,
  WS_TEAM_MEETINGS_MAX,
  WS_TEAM_PEOPLE_MAX,
  WS_TEAM_TARGETS_MAX,
  WsTeam,
  WsTeamAttentionItem,
  WsTeamMember,
  WsTeamPerson,
  WsTeamPersonParams,
  WsTeamQuery,
} from './ws-team.ts';

const ID = '5f0f6f0a-0b1c-4a52-8f2b-1c2d3e4f5a6b';
const person = { id: ID, displayName: 'Report A1', designation: null, department: null };
const attention = { checkinsOverdue: 0, goalsNotUpdated: 0, reviewsWaiting: 0, actionsOverdue: 0, goalsAtRisk: 0, targetsBehind: 0 };
const member = {
  person,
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
  attention,
};
const period = { key: '2026-Q4', from: '2026-10-01', to: '2026-12-31', previousFrom: '2026-07-01', previousTo: '2026-09-30' };
const periods = { current: '2026-Q4', quarters: ['2026-Q4'] };
const team = {
  today: '2026-12-09',
  period,
  periods,
  people: [] as unknown[],
  goals: { total: 0, onTrack: 0, atRisk: 0, offTrack: 0, closed: 0, averageProgress: null, previousTotal: 0, progressChange: null },
  targets: { total: 0, averageAchievement: null, previousTotal: 0, achievementChange: null },
  oneOnOnes: { held: 0, previousHeld: 0 },
  reviews: null,
  feedbackGiven: 0,
  series: { weeks: [], values: [] },
  attention: [] as unknown[],
};

describe('the team read\'s quarter', () => {
  it('is Home\'s: a four-digit year, "-Q" and 1 to 4, optional, and nothing else is accepted in the query', () => {
    expect(WsTeamQuery.safeParse({}).success).toBe(true);
    expect(WsTeamQuery.safeParse({ period: '2026-Q4' }).success).toBe(true);
    for (const period of ['2026-Q0', '2026-Q5', '26-Q1', '2026-q1', '2026-Q1 ', 'quarter', '2026-01', '']) expect(WsTeamQuery.safeParse({ period }).success, period).toBe(false);
    expect(WsTeamQuery.safeParse({ period: '2026-Q4', extra: 1 }).success).toBe(false);
  });

  it('is the same in the person\'s read, whose id is a uuid', () => {
    expect(WS_TEAM_ENDPOINTS['API-361'].query.safeParse({ period: '2026-Q4' }).success).toBe(true);
    expect(WsTeamPersonParams.safeParse({ id: ID }).success).toBe(true);
    expect(WsTeamPersonParams.safeParse({ id: 'not-an-id' }).success).toBe(false);
  });
});

describe('the lists are capped', () => {
  it('holds at most 500 people and 12 attention items', () => {
    expect(WsTeam.safeParse({ ...team, people: Array.from({ length: WS_TEAM_PEOPLE_MAX }, () => member) }).success).toBe(true);
    expect(WsTeam.safeParse({ ...team, people: Array.from({ length: WS_TEAM_PEOPLE_MAX + 1 }, () => member) }).success).toBe(false);
    const item = { kind: 'goals_not_updated', person: { id: ID, displayName: 'Report A1' }, count: 1 };
    expect(WsTeam.safeParse({ ...team, attention: Array.from({ length: WS_TEAM_ATTENTION_MAX }, () => item) }).success).toBe(true);
    expect(WsTeam.safeParse({ ...team, attention: Array.from({ length: WS_TEAM_ATTENTION_MAX + 1 }, () => item) }).success).toBe(false);
    expect(WsTeamAttentionItem.safeParse({ ...item, count: 0 }).success).toBe(false);
  });

  it('holds at most 14 weeks of the chart: the week-ends of one quarter', () => {
    const weeks = (n: number) => Array.from({ length: n }, (_, i) => `2026-10-${String(i + 1).padStart(2, '0')}`);
    expect(WsTeam.safeParse({ ...team, series: { weeks: weeks(14), values: weeks(14).map(() => 50) } }).success).toBe(true);
    expect(WsTeam.safeParse({ ...team, series: { weeks: weeks(15), values: weeks(15).map(() => 50) } }).success).toBe(false);
  });

  it('caps the person page\'s goals, targets, meetings and grades', () => {
    const goal = { id: ID, title: 'Grow renewals', progress: 10, status: 'on_track', closed: false };
    const targetRow = { id: ID, metricName: 'Calls made', periodLabel: 'Q4', achievement: 30, elapsedPercent: 70, pace: 'behind' };
    const meeting = { id: ID, scheduledOn: '2026-12-10', startTime: null, state: 'scheduled' };
    const grade = { cycleName: 'Half-year', grade: { key: 'meets', label: 'Meets', tier: 'middle' } };
    const page = {
      today: '2026-12-09',
      period,
      periods,
      person,
      joinedOn: null,
      direct: true,
      goals: { total: 0, onTrack: 0, atRisk: 0, offTrack: 0, closed: 0, averageProgress: null, previousTotal: 0, progressChange: null, items: [] as unknown[] },
      targets: { total: 0, averageAchievement: null, previousTotal: 0, achievementChange: null, items: [] as unknown[] },
      oneOnOnes: { held: 0, previousHeld: 0, lastOn: null, openActions: 0, overdueActions: 0, meetings: [] as unknown[] },
      checkins: { lastOn: null, nextDueOn: null, overdue: 0 },
      review: null,
      grades: [] as unknown[],
      feedback: { requested: 0, received: 0, previousReceived: 0, given: 0 },
      attention,
    };
    const fill = <T>(item: T, n: number): T[] => Array.from({ length: n }, () => item);
    expect(WsTeamPerson.safeParse(page).success).toBe(true);
    expect(WsTeamPerson.safeParse({ ...page, goals: { ...page.goals, items: fill(goal, WS_TEAM_GOALS_MAX) } }).success).toBe(true);
    expect(WsTeamPerson.safeParse({ ...page, goals: { ...page.goals, items: fill(goal, WS_TEAM_GOALS_MAX + 1) } }).success).toBe(false);
    expect(WsTeamPerson.safeParse({ ...page, targets: { ...page.targets, items: fill(targetRow, WS_TEAM_TARGETS_MAX) } }).success).toBe(true);
    expect(WsTeamPerson.safeParse({ ...page, targets: { ...page.targets, items: fill(targetRow, WS_TEAM_TARGETS_MAX + 1) } }).success).toBe(false);
    expect(WsTeamPerson.safeParse({ ...page, oneOnOnes: { ...page.oneOnOnes, meetings: fill(meeting, WS_TEAM_MEETINGS_MAX) } }).success).toBe(true);
    expect(WsTeamPerson.safeParse({ ...page, oneOnOnes: { ...page.oneOnOnes, meetings: fill(meeting, WS_TEAM_MEETINGS_MAX + 1) } }).success).toBe(false);
    expect(WsTeamPerson.safeParse({ ...page, grades: fill(grade, WS_TEAM_GRADES_MAX) }).success).toBe(true);
    expect(WsTeamPerson.safeParse({ ...page, grades: fill(grade, WS_TEAM_GRADES_MAX + 1) }).success).toBe(false);
  });
});

describe('the contract carries no words', () => {
  it('refuses a field it does not name, so a note or an answer cannot ride along', () => {
    expect(WsTeamMember.safeParse(member).success).toBe(true);
    expect(WsTeamMember.safeParse({ ...member, note: 'text' }).success).toBe(false);
    expect(WsTeamMember.safeParse({ ...member, attention: { ...attention, text: 'x' } }).success).toBe(false);
    expect(WsTeam.safeParse({ ...team, feedback: [] }).success).toBe(false);
  });

  it('names the two endpoints in the team\'s id range, under /api/v1/team', () => {
    expect(Object.keys(WS_TEAM_ENDPOINTS)).toEqual(['API-360', 'API-361']);
    for (const e of Object.values(WS_TEAM_ENDPOINTS)) expect(e.path).toMatch(/^\/api\/v1\/team(\/|$)/);
  });
});

describe('the one attention rule', () => {
  it('is every kind with a count above zero, in the contract\'s order, and nothing else', () => {
    expect(attentionKinds(attention)).toEqual([]);
    expect(needsAttention(attention)).toBe(false);
    const some = { ...attention, targetsBehind: 2, goalsAtRisk: 1, actionsOverdue: 3 };
    expect(attentionKinds(some)).toEqual([
      { kind: 'actions_overdue', count: 3 },
      { kind: 'goals_at_risk', count: 1 },
      { kind: 'targets_behind', count: 2 },
    ]);
    expect(attentionTotal(some)).toBe(6);
    expect(needsAttention({ ...attention, goalsAtRisk: 1 })).toBe(true);
    expect(needsAttention({ ...attention, targetsBehind: 1 })).toBe(true);
  });

  it('orders people with most to look at first', () => {
    expect(moreAttention({ ...attention, goalsAtRisk: 1 }, { ...attention, goalsAtRisk: 3 })).toBeGreaterThan(0);
    expect(moreAttention({ ...attention }, { ...attention })).toBe(0);
  });
});
