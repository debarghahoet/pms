// What a new request holds and what stops it being sent, as pure functions (no page): who is asked, the limits, and the
// body that goes to the API.
import { WS_FEEDBACK_MAX_REVIEWERS } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { FEEDBACK } from '../copy.ts';
import { asked, bodyOf, problemsOf, type RequestDraft, totalAsked } from './request.ts';

const person = (id: string, displayName: string) => ({ id, displayName });
const ME = person('p1', 'Tech Manager A');
const PEER = person('p2', 'Peer P1');
const OTHER = person('p3', 'Peer P2');
const TODAY = '2026-12-09';

const DRAFT: RequestDraft = {
  subject: ME,
  reviewers: [{ person: PEER, relationship: 'peer' }],
  candidate: null,
  relationship: 'manager',
  includeSelf: true,
  dueOn: '2026-12-23',
  anonymity: 'anonymous',
};

describe('asked', () => {
  it('counts a person picked but not yet added, with the relationship chosen for them', () => {
    expect(asked({ ...DRAFT, candidate: OTHER })).toEqual([...DRAFT.reviewers, { person: OTHER, relationship: 'manager' }]);
    expect(totalAsked({ ...DRAFT, candidate: OTHER })).toBe(3); // two reviewers and the self assessment
    expect(totalAsked({ ...DRAFT, includeSelf: false })).toBe(1);
  });
});

describe('problemsOf', () => {
  it('finds nothing wrong with a complete request', () => {
    expect(problemsOf(DRAFT, TODAY)).toEqual({});
  });

  it('asks for a subject, a reviewer and a date from today on, each in its own words', () => {
    const found = problemsOf({ ...DRAFT, subject: null, reviewers: [], includeSelf: false, dueOn: '2026-12-08' }, TODAY);
    expect(found).toEqual({ subject: FEEDBACK.newRequest.aboutRequired, reviewers: FEEDBACK.newRequest.reviewersRequired, due: FEEDBACK.newRequest.dueInvalid });
    expect(problemsOf({ ...DRAFT, dueOn: 'next week' }, TODAY).due).toBe(FEEDBACK.newRequest.dueInvalid);
    expect(problemsOf({ ...DRAFT, dueOn: TODAY }, TODAY).due).toBeUndefined(); // today still counts
  });

  it('refuses more reviewers than the contract allows, counting the self assessment', () => {
    const many = Array.from({ length: WS_FEEDBACK_MAX_REVIEWERS }, (_, index) => ({ person: person(`r${String(index)}`, `Reviewer ${String(index)}`), relationship: 'peer' as const }));
    expect(problemsOf({ ...DRAFT, reviewers: many, includeSelf: false }, TODAY).reviewers).toBeUndefined();
    expect(problemsOf({ ...DRAFT, reviewers: many, includeSelf: true }, TODAY).reviewers).toBe(FEEDBACK.newRequest.reviewersTooMany(WS_FEEDBACK_MAX_REVIEWERS));
  });
});

describe('bodyOf', () => {
  it('sends the subject as their own reviewer first, then the others', () => {
    expect(bodyOf({ ...DRAFT, candidate: OTHER })).toEqual({
      subjectId: 'p1',
      reviewers: [
        { personId: 'p1', relationship: 'self' },
        { personId: 'p2', relationship: 'peer' },
        { personId: 'p3', relationship: 'manager' },
      ],
      dueOn: '2026-12-23',
      anonymity: 'anonymous',
    });
  });

  it('sends nothing while there is no subject', () => {
    expect(bodyOf({ ...DRAFT, subject: null })).toBeNull();
  });
});
