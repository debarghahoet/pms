// What the reviews screens work out for their words: the line under the team tile and the self review's due tile at every stage of a
// cycle, and the due date a team's rows share. Pure.
import type { WsReviewMineItem, WsReviewState, WsReviewTeamItem } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { REVIEWS } from './copy.ts';
import { awaitsAssessment, expectedPeople, selfDueNote, sharedDue, shortGrade, stepDue, teamTileNote } from './model.ts';

const STATES: readonly WsReviewState[] = ['draft', 'self_review', 'manager_review', 'calibration', 'published', 'closed'];
const T = REVIEWS.mine.tiles;

const cycleIn = (state: WsReviewState) => ({ id: 'c', name: 'H2 2026 review', state, periodFrom: '2026-07-01', periodTo: '2026-12-31', selfDueOn: null, managerDueOn: null });
const mineIn = (state: WsReviewState, own: Partial<WsReviewMineItem> = {}): WsReviewMineItem => ({
  id: 'r',
  cycle: cycleIn(state),
  selfDueOn: null,
  selfSubmittedAt: null,
  publishedAt: null,
  acknowledgedAt: null,
  finalGrade: null,
  next: 'wait',
  ...own,
});

describe('the team tile line', () => {
  it('says the team has no reviews when the read found no cycle, and never claims that no cycle is running', () => {
    expect(teamTileNote({ cycle: null })).toBe(T.teamNoReviews);
    expect(teamTileNote({ cycle: null })).not.toMatch(/running/i);
  });

  it('says the read failed', () => {
    expect(teamTileNote(null)).toBe(T.teamFailed);
  });

  it('is true at each stage: waiting on self reviews, open (no line), then closed', () => {
    const lines = Object.fromEntries(STATES.map((state) => [state, teamTileNote({ cycle: cycleIn(state) })]));
    expect(lines).toEqual({
      draft: T.teamWaitsSelf,
      self_review: T.teamWaitsSelf,
      manager_review: '',
      calibration: T.teamClosed,
      published: T.teamClosed,
      closed: T.teamClosed,
    });
  });
});

describe('the self review due tile line', () => {
  it('names the reason a date is missing: no review, no date set, already sent, or the stage has passed', () => {
    expect(selfDueNote(undefined)).toBe(T.noReviewHelp);
    expect(selfDueNote(mineIn('self_review', { next: 'write_self' }))).toBe(T.noDueDate);
    expect(selfDueNote(mineIn('manager_review', { selfSubmittedAt: '2026-12-01T10:00:00.000Z' }))).toBe(T.selfIn);
    expect(selfDueNote(mineIn('calibration'))).toBe(T.selfClosed);
    expect(selfDueNote(mineIn('published', { next: 'done' }))).toBe(T.selfClosed);
  });

  it('always gives a line, at every stage and whatever the person has done', () => {
    for (const state of STATES) for (const submitted of [null, '2026-12-01T10:00:00.000Z']) expect(selfDueNote(mineIn(state, { selfSubmittedAt: submitted })).length).toBeGreaterThan(0);
  });
});

const row = (own: Partial<WsReviewTeamItem>): Pick<WsReviewTeamItem, 'selfDueOn' | 'managerDueOn' | 'selfSubmitted' | 'managerSubmitted'> => ({ selfDueOn: '2026-12-14', managerDueOn: '2026-12-28', selfSubmitted: false, managerSubmitted: false, ...own });

describe('the due date a team shares', () => {
  it('reads the self review step while it is open and the assessment step after', () => {
    expect(stepDue(row({}), 'self_review')).toEqual({ due: '2026-12-14', done: false });
    expect(stepDue(row({ managerSubmitted: true }), 'manager_review')).toEqual({ due: '2026-12-28', done: true });
  });

  it('is shared when every row has the same date, and then is said once', () => {
    expect(sharedDue([row({}), row({ selfSubmitted: true })], 'self_review')).toEqual({ shared: true, due: '2026-12-14', done: false });
    expect(sharedDue([row({ selfSubmitted: true }), row({ selfSubmitted: true })], 'self_review').done).toBe(true);
  });

  it('is not shared once an extension makes one row differ, whichever rows a page shows', () => {
    expect(sharedDue([row({}), row({ managerDueOn: '2027-01-11' })], 'manager_review').shared).toBe(false);
    expect(sharedDue([row({}), row({ managerDueOn: null })], 'manager_review').shared).toBe(false);
  });

  it('has nothing to say for no rows or for rows with no date', () => {
    expect(sharedDue([], 'manager_review')).toEqual({ shared: true, due: null, done: true });
    expect(sharedDue([row({ managerDueOn: null })], 'manager_review')).toMatchObject({ shared: true, due: null });
  });
});

describe('expectedPeople', () => {
  it('rounds the shares of the people there are so they add up to them (largest remainder)', () => {
    const shares = [10, 20, 50, 15, 5];
    for (const total of [1, 7, 12, 37, 40, 41, 99]) {
      const people = expectedPeople(shares, total);
      expect(people.reduce<number>((sum, n) => sum + (n ?? 0), 0)).toBe(total);
    }
    expect(expectedPeople(shares, 37)).toEqual([4, 7, 18, 6, 2]);
  });

  it('leaves a grade with no share empty, and says none for no shares or no people', () => {
    expect(expectedPeople([50, null, 50], 5)).toEqual([3, null, 2]);
    expect(expectedPeople([null, null], 5)).toEqual([null, null]);
    expect(expectedPeople([10, 20], 0)).toEqual([0, 0]);
  });
});

describe('shortGrade', () => {
  it('drops a closing "expectations" and never cuts a name to its first word', () => {
    expect(shortGrade('Partially meets expectations')).toBe('Partially meets');
    expect(shortGrade('Meets expectations')).toBe('Meets');
    expect(shortGrade('Needs improvement')).toBe('Needs improvement');
    expect(shortGrade('Outstanding')).toBe('Outstanding');
    expect(shortGrade('Expectations')).toBe('Expectations');
  });
});

describe('assessments to write', () => {
  it("counts a direct report with no assessment once the self reviews are over, so the figure is the table's \"To write\" and \"Not written\" rows", () => {
    const mine = { direct: true, managerSubmitted: false };
    for (const state of ['manager_review', 'calibration', 'published', 'closed'] as const) expect(awaitsAssessment(mine, state), state).toBe(true);
    for (const state of ['draft', 'self_review'] as const) expect(awaitsAssessment(mine, state), state).toBe(false);
    expect(awaitsAssessment({ direct: true, managerSubmitted: true }, 'calibration')).toBe(false);
    expect(awaitsAssessment({ direct: false, managerSubmitted: false }, 'calibration')).toBe(false);
  });
});
