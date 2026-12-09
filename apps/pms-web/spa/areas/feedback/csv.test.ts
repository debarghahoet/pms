// The CSV a manager downloads from the results page: one line a reviewer, a column a question, and no cell a
// spreadsheet could read as a formula.
import type { WsFeedbackResults } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { buildCsv, csvCell } from './csv.ts';

const person = (n: string) => ({ id: `00000000-0000-4000-8000-00000000000${n}`, displayName: `Peer P${n}`, designation: null, department: null });

const RESULTS: WsFeedbackResults = {
  requestId: '00000000-0000-4000-8000-0000000000aa',
  title: 'Feedback for Report A1',
  kind: 'request',
  state: 'open',
  anonymity: 'anonymous',
  view: 'full',
  subject: person('9'),
  questions: [
    { id: 'delivers', kind: 'rating', text: 'Delivers, "on time"', required: true },
    { id: 'keep', kind: 'text', text: 'Keep doing', required: false },
  ],
  ratings: [],
  withheldGroups: [],
  comments: [],
  responses: [
    {
      reviewer: person('1'),
      relationship: 'peer',
      state: 'submitted',
      submittedAt: '2026-12-09T05:30:00.000Z',
      declineReason: null,
      answers: [
        { questionId: 'delivers', rating: 4, text: null },
        { questionId: 'keep', rating: null, text: '=HYPERLINK("x")' },
      ],
      withheld: false,
    },
    { reviewer: person('2'), relationship: 'manager', state: 'declined', submittedAt: null, declineReason: 'No time, sorry', answers: [], withheld: false },
  ],
};

describe('csvCell', () => {
  it('quotes a cell and doubles its quotes', () => {
    expect(csvCell('say "hi", twice')).toBe('"say ""hi"", twice"');
    expect(csvCell(null)).toBe('""');
    expect(csvCell(4)).toBe('"4"');
  });

  it.each(['=1+1', '+1', '-1', '@sum', '\tx', '\rx'])('keeps %j from running as a formula', (text) => {
    expect(csvCell(text).startsWith(`"'`)).toBe(true);
  });
});

describe('buildCsv', () => {
  it('has a header of the fixed columns and the questions, and a line for every reviewer', () => {
    const lines = buildCsv(RESULTS).split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('"Reviewer","Relationship","Status","Submitted at","Decline reason","Delivers, ""on time""","Keep doing"');
    expect(lines[1]).toBe(`"Peer P1","Peer","Submitted","2026-12-09T05:30:00.000Z","","4","'=HYPERLINK(""x"")"`);
    expect(lines[2]).toBe('"Peer P2","Manager","Declined","","No time, sorry","",""');
  });
});
