// The action allow-list (08 §3.12, §A4.3).
import { describe, expect, it } from 'vitest';
import { AUDIT_ACTIONS, isAuditAction, isReadAction } from './actions.ts';

describe('AUDIT_ACTIONS', () => {
  it('names each action once, in lower-case dotted form', () => {
    expect(new Set(AUDIT_ACTIONS).size).toBe(AUDIT_ACTIONS.length);
    for (const action of AUDIT_ACTIONS) expect(action).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/);
  });

  it('accepts listed actions only', () => {
    expect(isAuditAction('checkin.submit')).toBe(true);
    expect(isAuditAction('team.move.accept')).toBe(true);
    for (const other of ['checkin.Submit', 'checkin.submit ', 'keka.sync', '', 3, null]) expect(isAuditAction(other)).toBe(false);
  });

  it("drops the sync's names and has no approval step for team changes (D10, §A1.2; pilot.keka.ingest is the approved pilot exception)", () => {
    for (const action of AUDIT_ACTIONS) {
      if (action === 'pilot.keka.ingest') continue;
      expect(action).not.toMatch(/keka|sync|^team\..*approve/);
    }
  });

  it('marks content reads by their `.view` suffix (§6.7)', () => {
    expect(AUDIT_ACTIONS.filter(isReadAction)).toEqual(['checkin.view', 'goal.view', 'upload.view', 'pilot.content.view']);
  });
});
