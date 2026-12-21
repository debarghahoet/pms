// The pilot's scheduled run (P12): what a run does at each time of day (the IST window, working days, the once-a-day purge) and that it
// does it: reminders made on a working morning, none at night or on a weekend, old items purged in the first run after 09:00.
import { env } from 'cloudflare:test';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { IsoInstant } from '@pms/platform/time';
import { uuid } from '@pms/platform/ids';
import { createTestOrg, rows, type TestOrg } from '../../workspace/core/testkit.ts';
import type { PilotNotifyEnv } from './item.ts';
import { planOf, runScheduled } from './scheduled.ts';

let org: TestOrg;
beforeAll(async () => {
  org = await createTestOrg();
});
beforeEach(async () => {
  await env.DB.batch([env.DB.prepare('DELETE FROM pilot_notification'), env.DB.prepare('DELETE FROM pilot_kpi')]);
});

const at = (iso: string) => iso as IsoInstant;
const scheduled = (iso: string) => runScheduled({ DB: env.DB } as PilotNotifyEnv, Date.parse(iso));
const count = async () => (await rows<{ n: number }>('SELECT count(*) AS n FROM pilot_notification'))[0]?.n;

async function aKpi(): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO pilot_kpi (id, person_id, origin, created_by, title, state, period, checkin, created_at, updated_at)
     VALUES (?1, ?2, 'own', ?2, 'A KPI', 'active', 'monthly', 'monthly', '2026-10-01T04:30:00.000Z', '2026-10-01T04:30:00.000Z')`,
  )
    .bind(uuid(), org.reportA1.id)
    .run();
}

describe('what a run does at each time', () => {
  it('makes reminders from 09:00 to before 19:00 IST on a working day', () => {
    expect(planOf(at('2026-12-21T03:29:00.000Z')).reminders).toBe(false); // 08:59
    expect(planOf(at('2026-12-21T03:30:00.000Z'))).toEqual({ today: '2026-12-21', reminders: true, purge: true }); // 09:00 Monday
    expect(planOf(at('2026-12-21T13:29:00.000Z')).reminders).toBe(true); // 18:59
    expect(planOf(at('2026-12-21T13:30:00.000Z')).reminders).toBe(false); // 19:00
    expect(planOf(at('2026-12-25T10:00:00.000Z')).reminders).toBe(true); // Friday
    expect(planOf(at('2026-12-26T05:00:00.000Z')).reminders).toBe(false); // Saturday
    expect(planOf(at('2026-12-27T05:00:00.000Z')).reminders).toBe(false); // Sunday
  });

  it('works on the IST day, not the UTC day', () => {
    // 23:00 UTC on Sunday 20 December is 04:30 IST on Monday 21 December: before the window; 03:30 UTC on the 21st is 09:00
    expect(planOf(at('2026-12-20T23:00:00.000Z'))).toEqual({ today: '2026-12-21', reminders: false, purge: false });
    // Friday 18:30 UTC is 00:00 Saturday IST
    expect(planOf(at('2026-12-25T18:30:00.000Z')).today).toBe('2026-12-26');
  });

  it('purges once a day, in the first 15-minute run from 09:00, weekends too', () => {
    expect(planOf(at('2026-12-21T03:15:00.000Z')).purge).toBe(false); // 08:45
    expect(planOf(at('2026-12-21T03:30:00.000Z')).purge).toBe(true);
    expect(planOf(at('2026-12-21T03:44:00.000Z')).purge).toBe(true);
    expect(planOf(at('2026-12-21T03:45:00.000Z')).purge).toBe(false); // 09:15
    expect(planOf(at('2026-12-26T03:30:00.000Z')).purge).toBe(true); // Saturday
  });
});

describe('a run', () => {
  it('makes the day\'s reminders on a working morning, once however many runs there are', async () => {
    await aKpi();
    await scheduled('2026-12-21T03:30:00.000Z');
    expect(await count()).toBe(2); // the person's check-in and the manager's rating, both for November
    await scheduled('2026-12-21T03:45:00.000Z');
    await scheduled('2026-12-21T09:00:00.000Z');
    expect(await count()).toBe(2);
  });

  it('makes none before 09:00, at 19:00 or later, or on a weekend', async () => {
    await aKpi();
    await scheduled('2026-12-21T03:15:00.000Z'); // 08:45
    await scheduled('2026-12-21T13:30:00.000Z'); // 19:00
    await scheduled('2026-12-26T04:00:00.000Z'); // Saturday 09:30
    await scheduled('2026-12-27T04:00:00.000Z'); // Sunday
    expect(await count()).toBe(0);
  });

  it('settles what cleared in the same run, before it makes more', async () => {
    await aKpi();
    await scheduled('2026-12-21T03:30:00.000Z');
    await env.DB.prepare(`UPDATE pilot_kpi SET state = 'closed', closed_at = '2026-12-21T05:00:00.000Z', version = version + 1`).run();
    await scheduled('2026-12-22T03:30:00.000Z');
    expect((await rows<{ n: number }>('SELECT count(*) AS n FROM pilot_notification WHERE done_at IS NOT NULL'))[0]?.n).toBe(2);
  });

  it('purges items older than 90 days, once done or read, in the first run after 09:00 only', async () => {
    const old = (key: string, readAt: string | null) =>
      env.DB.prepare(
        `INSERT INTO pilot_notification (id, person_id, kind, dedupe_key, read_at, created_at, updated_at) VALUES (?1, ?2, 'self_feedback_asked', ?3, ?4, '2026-06-01T04:30:00.000Z', '2026-06-01T04:30:00.000Z')`,
      )
        .bind(uuid(), org.reportA2.id, key, readAt)
        .run();
    await old('purge:read', '2026-06-02T04:30:00.000Z');
    await old('purge:open', null); // neither read nor done: an open item stays (review D6)
    await scheduled('2026-12-21T03:45:00.000Z'); // 09:15: not the purge run
    expect(await count()).toBe(2);
    await scheduled('2026-12-21T03:30:00.000Z'); // 09:00
    expect(await count()).toBe(1);
  });
});
