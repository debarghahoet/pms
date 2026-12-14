// The "people only" seed (a brand-new workspace): departments, people and who reports to whom, and nothing they would have done since. It is the
// database a new client starts with, built to check the screens that have nothing in them. Both tiers apply with every constraint in force.
import { env } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import { seedTestDatabase } from './testkit.ts';

beforeAll(async () => {
  await seedTestDatabase(env.DB, { peopleOnly: true });
});

const count = async (table: string): Promise<number> => (await env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<{ n: number }>())?.n ?? -1;

describe('the people-only seed', () => {
  it('has the people, the departments and the reporting lines', async () => {
    expect(await count('person')).toBeGreaterThan(10);
    expect((await env.DB.prepare(`SELECT count(*) AS n FROM org_unit WHERE kind = 'department'`).first<{ n: number }>())?.n).toBeGreaterThan(0);
    expect(await count('reporting_line')).toBeGreaterThan(10);
  });

  it('has no goals, targets, 1:1s, feedback, reviews, check-ins or cycles', async () => {
    for (const table of [
      'ws_objective', 'ws_key_result', 'ws_kr_update', 'ws_target', 'ws_target_entry', 'ws_meeting', 'ws_meeting_item', 'ws_feedback_request', 'ws_review_cycle', 'ws_review',
      'goal', 'cycle', 'assignment', 'record',
    ]) {
      expect(await count(table), table).toBe(0);
    }
  });

  it('keeps every foreign key', async () => {
    expect((await env.DB.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);
  });
});
