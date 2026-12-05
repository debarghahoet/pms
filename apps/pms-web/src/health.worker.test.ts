// API-006 against a real D1 (08 §7.3, §9.7): before the migrations it reports no database and still answers 200; after
// them, JOB-01's heartbeat and today's quota share; and an answer is kept 30 seconds. The tests run in order: the
// first sees this file's empty database.
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { Health } from '@pms/contracts/api';
import { addMs, nowUtc } from '@pms/platform/time';
import { createApp } from './app';
import { prepareDb, testEnv } from './test-fixtures';

const db = env.DB;

async function check(app = createApp(testEnv(db))): Promise<Health> {
  const res = await app.request('https://pms.test/healthz', {}, testEnv(db));
  expect(res.status).toBe(200);
  expect(res.headers.get('cache-control')).toBe('no-store');
  return Health.parse(await res.json());
}

describe('API-006 GET /healthz', () => {
  it('reports no database before the migrations, with 200', async () => {
    expect(await check()).toEqual({ ok: false, db: false, quotaPct: 0, lastTickAt: null });
  });

  it("reports JOB-01's heartbeat and the highest share of a daily limit used today (UTC)", async () => {
    await prepareDb(db);
    expect(await check()).toEqual({ ok: true, db: true, quotaPct: 0, lastTickAt: null });
    const now = nowUtc();
    const tick = addMs(now, -60_000);
    await db.batch([
      db
        .prepare("INSERT INTO job_schedule (job, rule, next_due_at, last_slot) VALUES ('JOB-01', 'every minute', ?1, ?2)")
        .bind(now, tick),
      db
        .prepare('INSERT INTO quota_status (day_utc, requests, rows_read, rows_written, measured_at) VALUES (?1, 30000, 1000000, 41234, ?2)')
        .bind(now.slice(0, 10), now),
      // Yesterday's row doesn't count.
      db
        .prepare('INSERT INTO quota_status (day_utc, requests, rows_read, rows_written, measured_at) VALUES (?1, 99000, 0, 0, ?2)')
        .bind(addMs(now, -86_400_000).slice(0, 10), now),
    ]);
    expect(await check()).toEqual({ ok: true, db: true, quotaPct: 41.2, lastTickAt: tick });
  });

  it('keeps an answer 30 seconds per route table, so a burst of checks costs one read', async () => {
    const app = createApp(testEnv(db));
    const first = await check(app);
    await db.prepare("UPDATE job_schedule SET last_slot = ?1, version = version + 1 WHERE job = 'JOB-01'").bind(nowUtc()).run();
    expect(await check(app)).toEqual(first);
    expect((await check()).lastTickAt).not.toBe(first.lastTickAt);
  });

  it('reports a heartbeat that is not an instant as missing', async () => {
    await db.prepare("UPDATE job_schedule SET last_slot = '2026-12-05 06:00', version = version + 1 WHERE job = 'JOB-01'").run();
    expect((await check()).lastTickAt).toBeNull();
  });
});
