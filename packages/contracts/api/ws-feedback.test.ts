import { describe, expect, it } from 'vitest';
import { WsFeedbackToGive } from './ws-feedback.ts';

const PERSON = { id: '3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b', displayName: 'Report A1', designation: null, department: null };
const row = {
  requestId: '6b1d0f4e-2a3c-4b5d-8e9f-0a1b2c3d4e5f',
  title: 'Feedback for Report A1',
  subject: PERSON,
  relationship: 'peer',
  state: 'pending',
  requestState: 'open',
  dueOn: '2027-01-31',
  anonymity: 'anonymous',
  questionCount: 3,
  footer: { kind: 'request', state: 'open', view: 'none', canClose: false, canRelease: false, mine: 'pending' },
};

describe('a To-give row', () => {
  it('carries how many questions the request asks, a whole number from none up', () => {
    expect(WsFeedbackToGive.parse(row).questionCount).toBe(3);
    expect(WsFeedbackToGive.parse({ ...row, questionCount: 0 }).questionCount).toBe(0);
    for (const questionCount of [-1, 2.5, '3', null]) expect(WsFeedbackToGive.safeParse({ ...row, questionCount }).success).toBe(false);
  });

  it('is refused without the count: the answer drawer cannot hold its footer without it', () => {
    expect(WsFeedbackToGive.safeParse({ ...row, questionCount: undefined }).success).toBe(false);
  });
});
