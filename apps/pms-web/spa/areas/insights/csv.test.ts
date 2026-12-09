// The CSV: a cell that could run as a formula, and the file's header and lines.
import type { WsInsightsPerson } from '@pms/contracts/api';
import { describe, expect, it } from 'vitest';
import { csvCell, insightsCsv } from './csv.ts';

const person = (n: number, name: string, more: Partial<WsInsightsPerson> = {}): WsInsightsPerson => ({
  person: { id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, displayName: name, designation: null, department: null },
  goals: 0,
  goalsOnTrack: 0,
  goalsAtRisk: 0,
  goalsOffTrack: 0,
  goalsStale: 0,
  goalsAligned: 0,
  goalsAwaitingApproval: 0,
  alignedPercent: null,
  targets: 0,
  targetsBehind: 0,
  targetAchievement: null,
  oneOnOnesHeld: 0,
  lastOneOnOneOn: null,
  feedbackPending: 0,
  feedbackResponded: 0,
  feedbackReceived: 0,
  feedbackGiven: 0,
  reviewStage: null,
  ...more,
});

describe('the CSV', () => {
  it('keeps a formula as text and quotes what needs it', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('-1')).toBe("'-1");
    expect(csvCell('a, "b"')).toBe('"a, ""b"""');
    expect(csvCell(-1)).toBe('-1'); // a number is a number
    expect(csvCell(null)).toBe('');
  });

  it('has a header and a line for each person', () => {
    const lines = insightsCsv([person(1, 'A')]).slice(1).trimEnd().split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe('A,,,0,0,0,0,,0,0,,0,,0,0,');
  });
});
