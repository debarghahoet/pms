import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';

describe('Workers test pool', () => {
  it('binds a local D1 as DB', async () => {
    expect(await env.DB.prepare('SELECT 1 AS one').first('one')).toBe(1);
  });
});
