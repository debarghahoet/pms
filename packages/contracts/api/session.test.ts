import { describe, expect, it } from 'vitest';
import { Session } from './session.ts';

const PERSON = '3f2a9c1e-8b7d-4e6f-9a1b-2c3d4e5f6a7b';
const PROGRAMME = '6b1d0f4e-2a3c-4b5d-8e9f-0a1b2c3d4e5f';

/** What WI-LL-08 can fill from 08 §8.3's one query and the policy engine; the banners left to their defaults. */
const minimal = {
  person: { id: PERSON, displayName: 'Pod Manager B', status: 'active' },
  via: 'google',
  roles: [{ role: 'programme_owner', validTo: null }],
  prefs: { firstRunSeen: false, guideSeen: {} },
  mode: 'normal',
  notice: null,
  stepUpUntil: null,
  idleLimitSeconds: 1800,
  absoluteExpiresAt: '2027-01-04T11:30:00.000Z',
  capabilities: ['team.my_team', 'oversight.completion'],
};
const with_ = (over: Record<string, unknown>) => ({ ...minimal, ...over });
const ok = (v: unknown) => Session.safeParse(v).success;

describe('Session (API-005)', () => {
  it('parses what the server can fill now, defaulting every banner to none', () => {
    expect(Session.parse(minimal).banners).toEqual({ actingFor: [], rolesPaused: false, hotfixes: [], guidesUpdated: [], pause: null });
  });

  it('parses a session with every banner and flag set', () => {
    const full = with_({
      person: { id: PERSON, displayName: 'Engineer C', status: 'on_notice' },
      via: 'persona', // staging only (08 §A4.1a)
      roles: [{ role: 'hrbp', validTo: '2027-03-31' }],
      prefs: { firstRunSeen: true, guideSeen: { [PROGRAMME]: 3 } },
      mode: 'read_only',
      notice: { from: '2026-12-12T17:30:00.000Z', to: '2026-12-12T18:00:00.000Z', code: 'planned_maintenance' },
      stepUpUntil: '2027-01-04T04:10:00.000Z',
      idleLimitSeconds: 900,
      banners: {
        actingFor: [{ delegationId: PROGRAMME, delegatorName: 'Manager A', validTo: '2027-03-31' }],
        rolesPaused: true,
        hotfixes: [{ programmeId: PROGRAMME, programmeTitle: 'Tech growth check-ins', on: '2027-01-06' }],
        guidesUpdated: [{ programmeId: PROGRAMME, programmeTitle: 'Tech growth check-ins', seq: 4 }],
        pause: { from: '2027-01-05T12:34:00.000Z', to: '2027-01-06T00:00:00.000Z' },
      },
    });
    expect(ok(full)).toBe(true);
  });

  it('refuses what a session can never hold', () => {
    const refused = [
      with_({ person: { id: PERSON, displayName: 'Engineer C', status: 'exited' } }), // AZ-11 ends the session
      with_({ person: { id: 'not-a-uuid', displayName: 'Engineer C', status: 'active' } }),
      with_({ person: { id: PERSON, displayName: '', status: 'active' } }),
      with_({ via: 'password' }), // Google or, on staging, a persona (08 §A1.9)
      with_({ roles: [{ role: 'data_steward', validTo: null }] }), // D10
      with_({ roles: [{ role: 'hr_admin', validTo: '31/03/2027' }] }),
      with_({ prefs: { firstRunSeen: false, guideSeen: { tech: 1 } } }),
      with_({ prefs: { firstRunSeen: false, guideSeen: { [PROGRAMME]: 0 } } }),
      with_({ mode: 'maintenance' }),
      with_({ notice: { from: '2026-12-12T17:30:00.000Z', to: '2026-12-12T18:00:00.000Z', code: 'Save your work now' } }),
      with_({ stepUpUntil: '2027-01-04T04:10:00Z' }), // instants carry milliseconds (08 §7.1)
      with_({ idleLimitSeconds: 600 }),
      with_({ capabilities: ['team.my_team', 'team.my_team'] }),
      with_({ capabilities: ['team.everything'] }),
      with_({ email: 'not sent' }),
      with_({ banners: { rolesPaused: 'yes' } }),
      with_({ viewingAs: { displayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z' } }), // both times, or null
      with_({ viewingAs: { displayName: '', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2026-12-09T05:30:00.000Z' } }),
      with_({ viewingAs: { displayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00Z', expiresAt: '2026-12-09T05:30:00.000Z' } }),
      with_({ viewingAs: { displayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2026-12-09T05:30:00.000Z', id: PERSON } }),
    ];
    for (const [i, s] of refused.entries()) expect(ok(s), `case ${i}`).toBe(false);
    for (const required of ['capabilities', 'via']) {
      const without: Record<string, unknown> = { ...minimal };
      delete without[required];
      expect(ok(without), required).toBe(false);
    }
  });

  it('says who is really signed in while an admin views as someone, and reads an absent field as not viewing', () => {
    const viewing = { displayName: 'HR Admin A', startedAt: '2026-12-09T05:00:00.000Z', expiresAt: '2026-12-09T05:30:00.000Z' };
    expect(Session.parse(with_({ viewingAs: viewing })).viewingAs).toEqual(viewing);
    expect(Session.parse(with_({ viewingAs: null })).viewingAs).toBeNull();
    expect(Session.parse(minimal).viewingAs).toBeUndefined(); // the server always sends one of the two; a fixture may not
  });
});
